import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Circle,
  Compass,
  Copy,
  Diamond,
  Download,
  Droplet,
  Eraser,
  Eye,
  EyeOff,
  Flame,
  FlipHorizontal,
  FlipVertical,
  Grid,
  Hand,
  Hexagon,
  Highlighter,
  ImagePlus,
  Layers,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  MousePointer,
  MoveHorizontal,
  PaintBucket,
  Palette,
  PenTool,
  Pencil,
  Pipette,
  Redo2,
  RotateCw,
  Ruler,
  Shapes,
  Sliders,
  Sparkles,
  Square,
  Star,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CustomColorCodeButton,
  normalizeColorCodeInput,
} from '../ui/CustomColorCodeButton';

export interface SketchPoint {
  x: number;
  y: number;
}

export type SketchToolKind =
  | 'pen'
  | 'calligraphy'
  | 'airbrush'
  | 'charcoal'
  | 'watercolor'
  | 'oil_paint'
  | 'pixel_brush'
  | 'smudge_blend'
  | 'ink_splatter'
  | 'highlighter'
  | 'stipple'
  | 'tape'
  | 'line'
  | 'curve'
  | 'arrow'
  | 'double_arrow'
  | 'rect'
  | 'rounded_rect'
  | 'ellipse'
  | 'triangle'
  | 'right_triangle'
  | 'diamond'
  | 'hexagon'
  | 'star'
  | 'callout_bubble'
  | 'text';

export type SketchDashKind = 'solid' | 'dashed' | 'dotted';
export type SketchBlendMode = 'normal' | 'multiply' | 'screen' | 'overlay';

export interface SketchStroke {
  color: string;
  width: number;
  points: SketchPoint[];
  tool?: SketchToolKind;
  dash?: SketchDashKind;
  filled?: boolean;
  solidFill?: boolean;
  fillColor?: string;
  opacity?: number;
  layerId?: number;
  blendMode?: SketchBlendMode;
  text?: string;
  bgImage?: string;
  bgOpacity?: number;
  canvasBgColor?: string;
  isBgCarrier?: boolean;
}

type ActiveToolMode =
  | SketchToolKind
  | 'eraser'
  | 'pixel_eraser'
  | 'bucket'
  | 'eyedropper'
  | 'select'
  | 'pan'
  | 'laser';

type SymmetryMode =
  | 'off'
  | 'horizontal'
  | 'vertical'
  | 'quad'
  | 'mandala6'
  | 'mandala8'
  | 'mandala12';

type RulerToolKind =
  | 'off'
  | 'straight'
  | 'protractor'
  | 'set_square'
  | 'circle_stencil'
  | 'parallel_grid';

type StabilizerLevel = 'off' | 'basic' | 'weighted';

type CanvasPaperKind =
  | 'plain'
  | 'grid'
  | 'dots'
  | 'ruled'
  | 'isometric'
  | 'cornell'
  | 'perspective'
  | 'thirds';

type InlineCanvasHeight = 'compact' | 'original' | 'tall';

type StudioDropdownId =
  | 'brushes'
  | 'shapes'
  | 'eraser'
  | 'size'
  | 'symmetry'
  | 'rulers'
  | 'layers'
  | 'paper'
  | 'colors'
  | 'export'
  | null;

interface LaserTrail {
  id: number;
  points: SketchPoint[];
  createdAt: number;
}

const MS_PAINT_PALETTE = [
  '#0f172a',
  '#475569',
  '#991b1b',
  '#dc2626',
  '#ea580c',
  '#d97706',
  '#ca8a04',
  '#16a34a',
  '#059669',
  '#0d9488',
  '#0284c7',
  '#2563eb',
  '#4f46e5',
  '#7c3aed',
  '#9333ea',
  '#db2777',
  '#e11d48',
  '#78350f',
  '#ffffff',
  '#cbd5e1',
  '#fecaca',
  '#fed7aa',
  '#fef08a',
  '#bbf7d0',
  '#bae6fd',
  '#e0e7ff',
  '#f3e8ff',
  '#fce7f3',
];

const SKETCH_TAPE_COLORS = [
  '#f59e0b',
  '#10b981',
  '#0ea5e9',
  '#f43f5e',
  '#8b5cf6',
  '#f97316',
  '#14b8a6',
  '#334155',
  '#1e293b',
];

const BASE_CENTER_X = 500;
const BASE_CENTER_Y = 250;
const BASE_VIEW_H = 500;
const MIN_POINT_DIST = 2;
const MAX_POINTS_PER_STROKE = 800;
const MAX_STROKES = 600;

const VALID_TOOLS = new Set<SketchToolKind>([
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
  'line',
  'curve',
  'arrow',
  'double_arrow',
  'rect',
  'rounded_rect',
  'ellipse',
  'triangle',
  'right_triangle',
  'diamond',
  'hexagon',
  'star',
  'callout_bubble',
  'text',
]);

const BRUSH_TOOLS = new Set<SketchToolKind>([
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

const GEOMETRIC_TOOLS = new Set<SketchToolKind>([
  'line',
  'curve',
  'arrow',
  'double_arrow',
  'rect',
  'rounded_rect',
  'ellipse',
  'triangle',
  'right_triangle',
  'diamond',
  'hexagon',
  'star',
  'callout_bubble',
]);

const CLOSED_SHAPE_TOOLS = new Set<SketchToolKind>([
  'rect',
  'rounded_rect',
  'ellipse',
  'triangle',
  'right_triangle',
  'diamond',
  'hexagon',
  'star',
  'callout_bubble',
]);

const BRUSH_PRESETS: Array<{
  id: SketchToolKind;
  label: string;
  shortLabel: string;
  desc: string;
  badge: string;
}> = [
  {
    id: 'pen',
    label: 'MS Paint Pencil',
    shortLabel: 'Pencil',
    desc: 'Crisp precision solid vector liner',
    badge: 'Paint',
  },
  {
    id: 'calligraphy',
    label: 'Fountain / Calligraphy Ink',
    shortLabel: 'Ink Pen',
    desc: 'Smooth Bezier ribbon ink stroke',
    badge: 'Krita',
  },
  {
    id: 'airbrush',
    label: 'Krita Soft Airbrush',
    shortLabel: 'Airbrush',
    desc: 'Feathered multi-ring glowing spray',
    badge: 'Krita',
  },
  {
    id: 'charcoal',
    label: 'Charcoal & Chalk Pencil',
    shortLabel: 'Charcoal',
    desc: 'Textured dry-media tooth grain',
    badge: 'Krita',
  },
  {
    id: 'watercolor',
    label: 'Watercolor Wet Wash',
    shortLabel: 'Watercolor',
    desc: 'Translucent glazing brush stroke',
    badge: 'Krita',
  },
  {
    id: 'oil_paint',
    label: 'Oil Bristle Impasto',
    shortLabel: 'Oil Brush',
    desc: 'Rich heavy-body oil bristle stroke',
    badge: 'Krita',
  },
  {
    id: 'pixel_brush',
    label: '1-Bit Pixel Art Pen',
    shortLabel: 'Pixel Pen',
    desc: 'Sharp grid-snapped pixel art liner',
    badge: 'Paint',
  },
  {
    id: 'smudge_blend',
    label: 'Pastel Smudge Blend',
    shortLabel: 'Smudge',
    desc: 'Soft creamy pastel blending brush',
    badge: 'Krita',
  },
  {
    id: 'ink_splatter',
    label: 'Ink Splatter & Spray',
    shortLabel: 'Splatter',
    desc: 'Textured comic ink spatter drops',
    badge: 'Krita',
  },
  {
    id: 'highlighter',
    label: 'Chisel Marker Highlighter',
    shortLabel: 'Marker',
    desc: 'Flat translucent study marker',
    badge: 'Paint',
  },
  {
    id: 'stipple',
    label: 'Stipple Pattern Pen',
    shortLabel: 'Stipple',
    desc: 'Rhythmic dotted ink pattern',
    badge: 'Krita',
  },
  {
    id: 'tape',
    label: 'Study Masking Tape',
    shortLabel: 'Study Tape',
    desc: 'Cover answers; tap tape to peek/hide',
    badge: 'Study',
  },
];

const SHAPE_PRESETS: Array<{
  id: SketchToolKind;
  label: string;
  shortLabel: string;
}> = [
  { id: 'line', label: 'Straight Line', shortLabel: 'Line' },
  { id: 'curve', label: 'Curved Arc', shortLabel: 'Arc' },
  { id: 'arrow', label: 'Single Arrow', shortLabel: 'Arrow' },
  { id: 'double_arrow', label: '2-Way Arrow', shortLabel: '2-Arrow' },
  { id: 'rect', label: 'Rectangle', shortLabel: 'Rect' },
  { id: 'rounded_rect', label: 'Rounded Rectangle', shortLabel: 'Round Rect' },
  { id: 'ellipse', label: 'Circle / Ellipse', shortLabel: 'Oval' },
  { id: 'triangle', label: 'Equilateral Triangle', shortLabel: 'Triangle' },
  { id: 'right_triangle', label: 'Right Triangle', shortLabel: 'Right Tri' },
  { id: 'diamond', label: 'Diamond / Decision', shortLabel: 'Diamond' },
  { id: 'hexagon', label: 'Hexagon Polygon', shortLabel: 'Hexagon' },
  { id: 'star', label: '5-Point Star', shortLabel: 'Star' },
  { id: 'callout_bubble', label: 'Speech Callout', shortLabel: 'Callout' },
];

const RULER_PRESETS: Array<{
  id: RulerToolKind;
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  {
    id: 'off',
    label: 'No Ruler Active',
    shortLabel: 'Rulers',
    desc: 'Freehand drawing without ruler guides',
  },
  {
    id: 'straight',
    label: 'Straight-Edge Ruler',
    shortLabel: 'Straight',
    desc: 'Rotatable metric edge snaps straight lines',
  },
  {
    id: 'protractor',
    label: '180° Angle Protractor',
    shortLabel: 'Protractor',
    desc: 'Snaps strokes along radial degree rays or arc',
  },
  {
    id: 'set_square',
    label: '45°/90° L-Set Square',
    shortLabel: 'Set Square',
    desc: 'Drafting triangle for 90° and 45° corners',
  },
  {
    id: 'circle_stencil',
    label: 'Concentric Circle Stencil',
    shortLabel: 'Circle Guide',
    desc: 'Circular ring template snaps orbital arcs',
  },
  {
    id: 'parallel_grid',
    label: 'Parallel Hatching Ruler',
    shortLabel: 'Hatch Ruler',
    desc: 'Locks parallel shading lines at fixed angle',
  },
];

const SYMMETRY_PRESETS: Array<{
  id: SymmetryMode;
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  {
    id: 'off',
    label: 'Symmetry Off',
    shortLabel: 'Symmetry',
    desc: 'Single normal brush stroke',
  },
  {
    id: 'horizontal',
    label: 'Horizontal Mirror',
    shortLabel: 'Mirror H',
    desc: 'Mirrors left & right across center axis',
  },
  {
    id: 'vertical',
    label: 'Vertical Mirror',
    shortLabel: 'Mirror V',
    desc: 'Mirrors top & bottom across center axis',
  },
  {
    id: 'quad',
    label: '4-Way Quad Mirror',
    shortLabel: 'Quad 4x',
    desc: 'Simultaneous 4-quadrant reflection',
  },
  {
    id: 'mandala6',
    label: '6-Ray Mandala Radial',
    shortLabel: 'Mandala 6',
    desc: 'Krita 6-axis kaleidoscopic mandala',
  },
  {
    id: 'mandala8',
    label: '8-Ray Mandala Radial',
    shortLabel: 'Mandala 8',
    desc: 'Krita 8-axis kaleidoscopic mandala',
  },
  {
    id: 'mandala12',
    label: '12-Ray Lotus Mandala',
    shortLabel: 'Mandala 12',
    desc: 'Intricate 12-petal radial geometry',
  },
];

const LAYER_DEFS = [
  { id: 1, name: 'Layer 1 · Base & Background' },
  { id: 2, name: 'Layer 2 · Primary Lineart' },
  { id: 3, name: 'Layer 3 · Color & Shading' },
  { id: 4, name: 'Layer 4 · Annotations & Tape' },
];

/**
 * Compact visual stroke preview & icon for each of the 12 MS Paint & Krita brushes.
 */
function BrushVisualPreview({ tool }: { tool: SketchToolKind }) {
  return (
    <svg
      width="26"
      height="14"
      viewBox="0 0 26 14"
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      {tool === 'pen' && (
        <path
          d="M2 11 C7 3, 14 11, 24 3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      )}
      {tool === 'calligraphy' && (
        <path
          d="M2 11 C8 2, 16 12, 24 3"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      )}
      {tool === 'airbrush' && (
        <g>
          <path
            d="M3 10 Q13 3 23 9"
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            strokeOpacity="0.25"
            strokeLinecap="round"
          />
          <path
            d="M3 10 Q13 3 23 9"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeOpacity="0.75"
            strokeLinecap="round"
          />
        </g>
      )}
      {tool === 'charcoal' && (
        <path
          d="M2 10 C8 4, 15 10, 24 4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeDasharray="3 1.2"
          strokeLinecap="round"
        />
      )}
      {tool === 'watercolor' && (
        <path
          d="M3 9 C9 3, 17 11, 23 5"
          fill="none"
          stroke="currentColor"
          strokeWidth="4.6"
          strokeOpacity="0.45"
          strokeLinecap="round"
        />
      )}
      {tool === 'oil_paint' && (
        <g>
          <path
            d="M2 9 C9 2, 16 12, 24 4"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M3 11 C10 4, 17 13, 23 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeOpacity="0.55"
            strokeLinecap="round"
          />
        </g>
      )}
      {tool === 'pixel_brush' && (
        <g fill="currentColor">
          <rect x="2" y="9" width="3" height="3" />
          <rect x="5" y="6" width="3" height="3" />
          <rect x="8" y="4" width="3" height="3" />
          <rect x="11" y="6" width="3" height="3" />
          <rect x="14" y="8" width="3" height="3" />
          <rect x="17" y="5" width="3" height="3" />
          <rect x="20" y="3" width="3" height="3" />
        </g>
      )}
      {tool === 'smudge_blend' && (
        <path
          d="M3 9 C9 4, 17 10, 23 5"
          fill="none"
          stroke="currentColor"
          strokeWidth="4.2"
          strokeOpacity="0.6"
          strokeDasharray="6 1.5"
          strokeLinecap="round"
        />
      )}
      {tool === 'ink_splatter' && (
        <g fill="currentColor">
          <circle cx="4" cy="9" r="1.6" />
          <circle cx="8" cy="5" r="1.2" />
          <circle cx="12" cy="8" r="2.1" />
          <circle cx="16" cy="4" r="1.1" />
          <circle cx="19" cy="9" r="1.7" />
          <circle cx="23" cy="5" r="1.4" />
        </g>
      )}
      {tool === 'highlighter' && (
        <line
          x1="3"
          y1="7"
          x2="23"
          y2="7"
          stroke="currentColor"
          strokeWidth="5.5"
          strokeOpacity="0.45"
          strokeLinecap="square"
        />
      )}
      {tool === 'stipple' && (
        <path
          d="M3 9 C9 3, 16 11, 23 4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeDasharray="1 3.5"
          strokeLinecap="round"
        />
      )}
      {tool === 'tape' && (
        <rect
          x="2"
          y="3.5"
          width="22"
          height="7"
          rx="2"
          fill="currentColor"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeDasharray="3 2"
        />
      )}
    </svg>
  );
}

/**
 * Compact visual geometric shape icon for the Shapes button & dropdown items.
 */
function ShapeVisualIcon({ tool }: { tool: SketchToolKind }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      className="shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {tool === 'line' && <line x1="2.5" y1="13.5" x2="13.5" y2="2.5" />}
      {tool === 'curve' && <path d="M2.5 12.5 Q8 2 13.5 11.5" />}
      {tool === 'arrow' && (
        <>
          <line x1="2.5" y1="12.5" x2="13" y2="3" />
          <polyline points="8.5 3 13 3 13 7.5" />
        </>
      )}
      {tool === 'double_arrow' && (
        <>
          <line x1="2.5" y1="8" x2="13.5" y2="8" />
          <polyline points="5.5 5 2.5 8 5.5 11" />
          <polyline points="10.5 5 13.5 8 10.5 11" />
        </>
      )}
      {tool === 'rect' && <rect x="2.5" y="3.5" width="11" height="9" />}
      {tool === 'rounded_rect' && (
        <rect x="2.5" y="3.5" width="11" height="9" rx="2.8" />
      )}
      {tool === 'ellipse' && <ellipse cx="8" cy="8" rx="5.5" ry="4.5" />}
      {tool === 'triangle' && <polygon points="8 2.5 13.5 13 2.5 13" />}
      {tool === 'right_triangle' && <polygon points="3 2.5 13.5 13 3 13" />}
      {tool === 'diamond' && <polygon points="8 2 14 8 8 14 2 8" />}
      {tool === 'hexagon' && (
        <polygon points="8 2 13 5 13 11 8 14 3 11 3 5" />
      )}
      {tool === 'star' && (
        <polygon points="8 2 9.8 6 14 6.4 10.8 9.2 11.8 13.5 8 11.2 4.2 13.5 5.2 9.2 2 6.4 6.2 6" />
      )}
      {tool === 'callout_bubble' && (
        <path d="M2.5 3.5 H13.5 V10.5 H7.5 L4.5 13.5 V10.5 H2.5 Z" />
      )}
    </svg>
  );
}

/**
 * Compact visual icon for Krita Mirror & Mandala Symmetry modes.
 */
function SymmetryVisualIcon({ mode }: { mode: SymmetryMode }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      className="shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {mode === 'off' && (
        <>
          <circle cx="8" cy="8" r="5.5" strokeDasharray="2 2" />
          <circle cx="8" cy="8" r="1.5" fill="currentColor" />
        </>
      )}
      {mode === 'horizontal' && (
        <>
          <line x1="8" y1="1.5" x2="8" y2="14.5" strokeDasharray="2 1.5" />
          <path d="M5.5 5 L2.5 8 L5.5 11" />
          <path d="M10.5 5 L13.5 8 L10.5 11" />
        </>
      )}
      {mode === 'vertical' && (
        <>
          <line x1="1.5" y1="8" x2="14.5" y2="8" strokeDasharray="2 1.5" />
          <path d="M5 5.5 L8 2.5 L11 5.5" />
          <path d="M5 10.5 L8 13.5 L11 10.5" />
        </>
      )}
      {mode === 'quad' && (
        <>
          <line x1="8" y1="1.5" x2="8" y2="14.5" />
          <line x1="1.5" y1="8" x2="14.5" y2="8" />
          <circle cx="4.5" cy="4.5" r="1" fill="currentColor" />
          <circle cx="11.5" cy="4.5" r="1" fill="currentColor" />
          <circle cx="4.5" cy="11.5" r="1" fill="currentColor" />
          <circle cx="11.5" cy="11.5" r="1" fill="currentColor" />
        </>
      )}
      {(mode === 'mandala6' || mode === 'mandala8' || mode === 'mandala12') && (
        <>
          <circle cx="8" cy="8" r="5.8" />
          <circle cx="8" cy="8" r="2.2" />
          <line x1="8" y1="1.5" x2="8" y2="14.5" />
          <line x1="1.5" y1="8" x2="14.5" y2="8" />
          <line x1="3.4" y1="3.4" x2="12.6" y2="12.6" />
          <line x1="12.6" y1="3.4" x2="3.4" y2="12.6" />
        </>
      )}
    </svg>
  );
}

/**
 * Compact visual icon for each Ruler tool in the Rulers dropdown.
 */
function RulerVisualIcon({ kind }: { kind: RulerToolKind }) {
  return (
    <svg
      width="16"
      height="15"
      viewBox="0 0 16 16"
      className="shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 'off' && (
        <>
          <rect x="2" y="5.5" width="12" height="5" rx="1" strokeOpacity="0.6" />
          <line x1="3" y1="13" x2="13" y2="3" />
        </>
      )}
      {kind === 'straight' && (
        <>
          <rect x="1.5" y="5" width="13" height="6" rx="1" />
          <line x1="4.5" y1="5" x2="4.5" y2="7.5" />
          <line x1="8" y1="5" x2="8" y2="8.5" />
          <line x1="11.5" y1="5" x2="11.5" y2="7.5" />
        </>
      )}
      {kind === 'protractor' && (
        <>
          <path d="M2 12 A6 6 0 0 1 14 12 Z" />
          <line x1="8" y1="12" x2="8" y2="6.5" />
          <line x1="8" y1="12" x2="11.5" y2="8" />
        </>
      )}
      {kind === 'set_square' && (
        <>
          <polygon points="2.5 2.5 13.5 13.5 2.5 13.5" />
          <polygon points="4.8 8.2 8.5 11.8 4.8 11.8" strokeWidth="1.1" />
        </>
      )}
      {kind === 'circle_stencil' && (
        <>
          <circle cx="8" cy="8" r="6" />
          <circle cx="8" cy="8" r="3" strokeDasharray="2 1.5" />
        </>
      )}
      {kind === 'parallel_grid' && (
        <>
          <line x1="2" y1="4" x2="14" y2="4" />
          <line x1="2" y1="8" x2="14" y2="8" />
          <line x1="2" y1="12" x2="14" y2="12" />
        </>
      )}
    </svg>
  );
}

function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Empty image'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(src);
      img.onload = () => {
        const maxW = 1024;
        const maxH = 600;
        const ratio = Math.min(1, maxW / (img.width || 1), maxH / (img.height || 1));
        const targetW = Math.max(1, Math.round(img.width * ratio));
        const targetH = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function sanitizeSketchStrokes(raw: unknown): SketchStroke[] {
  if (!Array.isArray(raw)) return [];
  const safe: SketchStroke[] = [];

  for (const item of raw) {
    if (safe.length >= MAX_STROKES) break;
    if (!item || typeof item !== 'object') continue;

    const rec = item as Record<string, unknown>;
    const rawBgImage =
      typeof rec.bgImage === 'string' && rec.bgImage.trim()
        ? rec.bgImage.trim()
        : undefined;
    const rawBgOpacity = Number(rec.bgOpacity);
    const bgOpacity = Number.isFinite(rawBgOpacity)
      ? Math.max(0.15, Math.min(1, rawBgOpacity))
      : undefined;
    const rawCanvasBgColor =
      typeof rec.canvasBgColor === 'string' && rec.canvasBgColor.trim()
        ? rec.canvasBgColor.trim()
        : undefined;
    const isBgCarrier = Boolean(rec.isBgCarrier);

    const rawPoints = rec.points;
    const cleanPoints: SketchPoint[] = [];
    if (Array.isArray(rawPoints)) {
      for (const pt of rawPoints) {
        if (cleanPoints.length >= MAX_POINTS_PER_STROKE) break;
        let x = Number.NaN;
        let y = Number.NaN;
        if (Array.isArray(pt) && pt.length >= 2) {
          x = Number(pt[0]);
          y = Number(pt[1]);
        } else if (pt && typeof pt === 'object') {
          const pObj = pt as Record<string, unknown>;
          x = Number(pObj.x);
          y = Number(pObj.y);
        }
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        cleanPoints.push({
          x: Math.round(Math.max(-2500, Math.min(4500, x))),
          y: Math.round(Math.max(-2500, Math.min(4500, y))),
        });
      }
    }

    const rawText =
      typeof rec.text === 'string' && rec.text.trim()
        ? rec.text.slice(0, 260)
        : undefined;

    if (cleanPoints.length === 0 && !rawBgImage && !rawCanvasBgColor && !rawText) {
      continue;
    }

    const rawColor =
      typeof rec.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(rec.color.trim())
        ? rec.color.trim()
        : MS_PAINT_PALETTE[0];
    const rawWidth = Number(rec.width);
    const width = Number.isFinite(rawWidth)
      ? Math.max(1, Math.min(64, Math.round(rawWidth)))
      : 3;
    const rawTool = rec.tool as SketchToolKind | undefined;
    const tool: SketchToolKind =
      rawTool && VALID_TOOLS.has(rawTool)
        ? rawTool
        : rawText
          ? 'text'
          : 'pen';

    const rawDash = rec.dash;
    const dash: SketchDashKind | undefined =
      rawDash === 'dashed' || rawDash === 'dotted' ? rawDash : undefined;
    const filled = Boolean(rec.filled);
    const solidFill = Boolean(rec.solidFill);
    const fillColor =
      typeof rec.fillColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(rec.fillColor.trim())
        ? rec.fillColor.trim()
        : undefined;
    const rawOpacity = Number(rec.opacity);
    const opacity = Number.isFinite(rawOpacity)
      ? Math.max(0.05, Math.min(1, rawOpacity))
      : undefined;
    const rawLayer = Number(rec.layerId);
    const layerId = Number.isFinite(rawLayer)
      ? Math.max(1, Math.min(4, Math.round(rawLayer)))
      : undefined;
    const blendMode: SketchBlendMode | undefined =
      rec.blendMode === 'multiply' ||
      rec.blendMode === 'screen' ||
      rec.blendMode === 'overlay'
        ? rec.blendMode
        : undefined;

    safe.push({
      color: rawColor,
      width,
      points: cleanPoints.length > 0 ? cleanPoints : [{ x: 100, y: 100 }],
      ...(tool !== 'pen' ? { tool } : {}),
      ...(dash ? { dash } : {}),
      ...(filled ? { filled: true } : {}),
      ...(solidFill ? { solidFill: true } : {}),
      ...(fillColor ? { fillColor } : {}),
      ...(opacity !== undefined ? { opacity } : {}),
      ...(layerId !== undefined ? { layerId } : {}),
      ...(blendMode ? { blendMode } : {}),
      ...(rawText ? { text: rawText } : {}),
      ...(rawBgImage ? { bgImage: rawBgImage } : {}),
      ...(bgOpacity !== undefined ? { bgOpacity } : {}),
      ...(rawCanvasBgColor ? { canvasBgColor: rawCanvasBgColor } : {}),
      ...(isBgCarrier ? { isBgCarrier: true } : {}),
    });
  }

  return safe;
}

function buildGeometricShapePoints(
  tool: SketchToolKind,
  start: SketchPoint,
  end: SketchPoint,
  constrainEqual = false
): SketchPoint[] {
  let x1 = start.x;
  let y1 = start.y;
  let x2 = end.x;
  let y2 = end.y;

  if (constrainEqual) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    if (tool === 'line' || tool === 'curve' || tool === 'arrow' || tool === 'double_arrow') {
      const dist = Math.hypot(dx, dy);
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      x2 = Math.round(x1 + Math.cos(angle) * dist);
      y2 = Math.round(y1 + Math.sin(angle) * dist);
    } else {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      x2 = Math.round(x1 + Math.sign(dx || 1) * side);
      y2 = Math.round(y1 + Math.sign(dy || 1) * side);
    }
  }

  if (tool === 'line') {
    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ];
  }

  if (tool === 'curve') {
    const steps = 28;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const midX = (x1 + x2) / 2 - dy * 0.28;
    const midY = (y1 + y2) / 2 + dx * 0.28;
    const pts: SketchPoint[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      pts.push({
        x: Math.round(u * u * x1 + 2 * u * t * midX + t * t * x2),
        y: Math.round(u * u * y1 + 2 * u * t * midY + t * t * y2),
      });
    }
    return pts;
  }

  if (tool === 'arrow' || tool === 'double_arrow') {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 6) {
      return [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ];
    }
    const headLen = Math.min(26, Math.max(12, len * 0.22));
    const angle = Math.atan2(dy, dx);
    const wingAngle = Math.PI / 6.5;

    const tipLeft: SketchPoint = {
      x: Math.round(x2 - headLen * Math.cos(angle - wingAngle)),
      y: Math.round(y2 - headLen * Math.sin(angle - wingAngle)),
    };
    const tipRight: SketchPoint = {
      x: Math.round(x2 - headLen * Math.cos(angle + wingAngle)),
      y: Math.round(y2 - headLen * Math.sin(angle + wingAngle)),
    };

    if (tool === 'double_arrow') {
      const tailLeft: SketchPoint = {
        x: Math.round(x1 + headLen * Math.cos(angle - wingAngle)),
        y: Math.round(y1 + headLen * Math.sin(angle - wingAngle)),
      };
      const tailRight: SketchPoint = {
        x: Math.round(x1 + headLen * Math.cos(angle + wingAngle)),
        y: Math.round(y1 + headLen * Math.sin(angle + wingAngle)),
      };
      return [
        tailLeft,
        { x: x1, y: y1 },
        tailRight,
        { x: x1, y: y1 },
        { x: x2, y: y2 },
        tipLeft,
        { x: x2, y: y2 },
        tipRight,
      ];
    }

    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
      tipLeft,
      { x: x2, y: y2 },
      tipRight,
    ];
  }

  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  const cx = Math.round((minX + maxX) / 2);
  const cy = Math.round((minY + maxY) / 2);
  const rx = (maxX - minX) / 2;
  const ry = (maxY - minY) / 2;

  if (tool === 'rect') {
    return [
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
      { x: minX, y: minY },
    ];
  }

  if (tool === 'rounded_rect') {
    const r = Math.min(24, rx * 0.35, ry * 0.35);
    const pts: SketchPoint[] = [];
    const corners = [
      { cx: maxX - r, cy: minY + r, startA: -Math.PI / 2, endA: 0 },
      { cx: maxX - r, cy: maxY - r, startA: 0, endA: Math.PI / 2 },
      { cx: minX + r, cy: maxY - r, startA: Math.PI / 2, endA: Math.PI },
      { cx: minX + r, cy: minY + r, startA: Math.PI, endA: (Math.PI * 3) / 2 },
    ];
    for (const c of corners) {
      for (let i = 0; i <= 6; i++) {
        const a = c.startA + ((c.endA - c.startA) * i) / 6;
        pts.push({
          x: Math.round(c.cx + Math.cos(a) * r),
          y: Math.round(c.cy + Math.sin(a) * r),
        });
      }
    }
    if (pts.length > 0) pts.push({ ...pts[0] });
    return pts;
  }

  if (tool === 'triangle') {
    return [
      { x: cx, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
      { x: cx, y: minY },
    ];
  }

  if (tool === 'right_triangle') {
    return [
      { x: minX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
      { x: minX, y: minY },
    ];
  }

  if (tool === 'diamond') {
    return [
      { x: cx, y: minY },
      { x: maxX, y: cy },
      { x: cx, y: maxY },
      { x: minX, y: cy },
      { x: cx, y: minY },
    ];
  }

  if (tool === 'hexagon') {
    const pts: SketchPoint[] = [];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      pts.push({
        x: Math.round(cx + Math.cos(a) * rx),
        y: Math.round(cy + Math.sin(a) * ry),
      });
    }
    return pts;
  }

  if (tool === 'star') {
    const pts: SketchPoint[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const scale = i % 2 === 0 ? 1 : 0.42;
      pts.push({
        x: Math.round(cx + Math.cos(a) * rx * scale),
        y: Math.round(cy + Math.sin(a) * ry * scale),
      });
    }
    return pts;
  }

  if (tool === 'callout_bubble') {
    const bodyBottom = minY + Math.round((maxY - minY) * 0.78);
    const tailTipX = minX + Math.round((maxX - minX) * 0.25);
    const tailLeftX = minX + Math.round((maxX - minX) * 0.28);
    const tailRightX = minX + Math.round((maxX - minX) * 0.44);
    return [
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: bodyBottom },
      { x: tailRightX, y: bodyBottom },
      { x: tailTipX, y: maxY },
      { x: tailLeftX, y: bodyBottom },
      { x: minX, y: bodyBottom },
      { x: minX, y: minY },
    ];
  }

  if (tool === 'ellipse') {
    const steps = 40;
    const pts: SketchPoint[] = [];
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      pts.push({
        x: Math.round(cx + Math.cos(theta) * rx),
        y: Math.round(cy + Math.sin(theta) * ry),
      });
    }
    return pts;
  }

  return [start, end];
}

function snapPointsToSmartShape(points: SketchPoint[]): SketchPoint[] {
  if (points.length < 5) return points;

  const first = points[0];
  const last = points[points.length - 1];
  let pathLen = 0;
  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;

  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    pathLen += Math.hypot(p1.x - p0.x, p1.y - p0.y);
    if (p1.x < minX) minX = p1.x;
    if (p1.x > maxX) maxX = p1.x;
    if (p1.y < minY) minY = p1.y;
    if (p1.y > maxY) maxY = p1.y;
  }

  const directDist = Math.hypot(last.x - first.x, last.y - first.y);
  const boxW = maxX - minX;
  const boxH = maxY - minY;
  const diag = Math.hypot(boxW, boxH);

  if (pathLen < 24 || diag < 18) return points;

  if (directDist / pathLen >= 0.87) {
    let endX = last.x;
    let endY = last.y;
    if (Math.abs(endY - first.y) < Math.abs(endX - first.x) * 0.09) {
      endY = first.y;
    } else if (Math.abs(endX - first.x) < Math.abs(endY - first.y) * 0.09) {
      endX = first.x;
    }
    return [first, { x: endX, y: endY }];
  }

  const isClosed = directDist <= Math.max(48, diag * 0.36);
  if (!isClosed || boxW < 20 || boxH < 20) return points;

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = boxW / 2;
  const ry = boxH / 2;

  let radialErrSum = 0;
  let rectErrSum = 0;
  for (const p of points) {
    const normR = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
    radialErrSum += Math.abs(normR - 1);

    const distToEdge = Math.min(
      Math.abs(p.x - minX) / rx,
      Math.abs(maxX - p.x) / rx,
      Math.abs(p.y - minY) / ry,
      Math.abs(maxY - p.y) / ry
    );
    rectErrSum += distToEdge;
  }

  const avgRadialErr = radialErrSum / points.length;
  const avgRectErr = rectErrSum / points.length;

  if (avgRadialErr < avgRectErr && avgRadialErr < 0.26) {
    return buildGeometricShapePoints(
      'ellipse',
      { x: minX, y: minY },
      { x: maxX, y: maxY }
    );
  }

  if (avgRectErr < 0.32) {
    return buildGeometricShapePoints(
      'rect',
      { x: minX, y: minY },
      { x: maxX, y: maxY }
    );
  }

  return points;
}

/**
 * Krita Weighted Brush Stabilizer: smooths hand jitter on freehand strokes.
 */
function applyKritaStabilizer(
  points: SketchPoint[],
  level: StabilizerLevel
): SketchPoint[] {
  if (level === 'off' || points.length < 4) return points;
  const passes = level === 'weighted' ? 2 : 1;
  let curr = points;
  for (let pass = 0; pass < passes; pass++) {
    const out: SketchPoint[] = [curr[0]];
    for (let i = 1; i < curr.length - 1; i++) {
      const prev = curr[i - 1];
      const pt = curr[i];
      const next = curr[i + 1];
      out.push({
        x: Math.round(prev.x * 0.22 + pt.x * 0.56 + next.x * 0.22),
        y: Math.round(prev.y * 0.22 + pt.y * 0.56 + next.y * 0.22),
      });
    }
    out.push(curr[curr.length - 1]);
    curr = out;
  }
  return curr;
}

/**
 * Generates mirrored / radial mandala symmetry strokes around (centerX, centerY)
 * like Krita's Multibrush & Mirror Symmetry engine.
 */
function buildSymmetryPointSets(
  basePoints: SketchPoint[],
  mode: SymmetryMode,
  centerX = BASE_CENTER_X,
  centerY = BASE_CENTER_Y
): SketchPoint[][] {
  if (mode === 'off' || basePoints.length === 0) return [basePoints];

  if (mode === 'horizontal') {
    return [
      basePoints,
      basePoints.map((p) => ({ x: Math.round(2 * centerX - p.x), y: p.y })),
    ];
  }

  if (mode === 'vertical') {
    return [
      basePoints,
      basePoints.map((p) => ({ x: p.x, y: Math.round(2 * centerY - p.y) })),
    ];
  }

  if (mode === 'quad') {
    return [
      basePoints,
      basePoints.map((p) => ({ x: Math.round(2 * centerX - p.x), y: p.y })),
      basePoints.map((p) => ({ x: p.x, y: Math.round(2 * centerY - p.y) })),
      basePoints.map((p) => ({
        x: Math.round(2 * centerX - p.x),
        y: Math.round(2 * centerY - p.y),
      })),
    ];
  }

  const rays = mode === 'mandala12' ? 12 : mode === 'mandala8' ? 8 : 6;
  const sets: SketchPoint[][] = [];
  for (let r = 0; r < rays; r++) {
    const angle = (r / rays) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    sets.push(
      basePoints.map((p) => {
        const dx = p.x - centerX;
        const dy = p.y - centerY;
        return {
          x: Math.round(centerX + dx * cos - dy * sin),
          y: Math.round(centerY + dx * sin + dy * cos),
        };
      })
    );
  }
  return sets;
}

function buildSvgPath(points: SketchPoint[], smooth = false): string {
  if (!Array.isArray(points) || points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x} ${p.y} L ${p.x} ${p.y}`;
  }
  if (!smooth || points.length < 3) {
    const parts: string[] = new Array(points.length);
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      parts[i] = i === 0 ? `M ${pt.x} ${pt.y}` : `L ${pt.x} ${pt.y}`;
    }
    return parts.join(' ');
  }
  const cmds: string[] = [`M ${points[0].x} ${points[0].y}`];
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i];
    const next = points[i + 1];
    const midX = Math.round((curr.x + next.x) * 0.5);
    const midY = Math.round((curr.y + next.y) * 0.5);
    cmds.push(`Q ${curr.x} ${curr.y} ${midX} ${midY}`);
  }
  const last = points[points.length - 1];
  cmds.push(`L ${last.x} ${last.y}`);
  return cmds.join(' ');
}

function computeStrokeBounds(stroke: SketchStroke): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (stroke.tool === 'text' || stroke.text) {
    const pt = stroke.points[0] || { x: 100, y: 100 };
    const fontSize = Math.max(14, stroke.width * 5);
    const estW = Math.max(40, (stroke.text || '').length * (fontSize * 0.58));
    const estH = fontSize * 1.25;
    return {
      minX: pt.x - 4,
      minY: pt.y - estH,
      maxX: pt.x + estW + 4,
      maxY: pt.y + 6,
    };
  }
  if (stroke.points.length === 0) {
    return { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  }
  let minX = stroke.points[0].x;
  let minY = stroke.points[0].y;
  let maxX = stroke.points[0].x;
  let maxY = stroke.points[0].y;
  for (const pt of stroke.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  const pad = Math.max(6, Math.round(stroke.width / 2) + 4);
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

function dashArrayFor(
  dash?: SketchDashKind,
  width = 3,
  tool?: SketchToolKind
): string | undefined {
  if (tool === 'stipple') return `${Math.max(1, width * 0.35)} ${Math.max(5, width * 2.1)}`;
  if (tool === 'ink_splatter') return `${Math.max(0.8, width * 0.25)} ${Math.max(7, width * 2.6)} ${Math.max(2, width * 0.6)} ${Math.max(9, width * 3.1)}`;
  if (tool === 'charcoal') return `${Math.max(4, width * 1.2)} ${Math.max(1.2, width * 0.35)}`;
  if (tool === 'smudge_blend') return `${Math.max(8, width * 2.1)} ${Math.max(1.5, width * 0.3)}`;
  if (dash === 'dashed') return `${Math.max(10, width * 3.2)} ${Math.max(6, width * 2)}`;
  if (dash === 'dotted') return `${Math.max(2, width * 0.8)} ${Math.max(6, width * 2.2)}`;
  return undefined;
}

/**
 * Parses custom user-entered color string (#RGB, #RRGGBB, rgb(r,g,b)) into normalized #rrggbb hex.
 */
function normalizeCustomColorCode(raw: string): string | null {
  return normalizeColorCodeInput(raw);
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function strokeNearPoint(stroke: SketchStroke, pt: SketchPoint, threshold: number): boolean {
  const pts = stroke.points;
  if (pts.length === 0) return false;
  if (pts.length === 1) return Math.hypot(pts[0].x - pt.x, pts[0].y - pt.y) <= threshold;
  for (let i = 0; i < pts.length - 1; i++) {
    if (distToSegment(pt.x, pt.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= threshold) {
      return true;
    }
  }
  return false;
}

function densifyStrokePoints(points: SketchPoint[], maxStep = 10): SketchPoint[] {
  if (points.length < 2) return points;
  const out: SketchPoint[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d > maxStep) {
      const steps = Math.min(80, Math.ceil(d / maxStep));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    out.push(b);
  }
  return out;
}

/**
 * Generates tiny, crisp 16x16 Microsoft Paint & Krita-style custom SVG data-URI cursors
 * with exact hotspot at the tip (1, 15).
 */
function buildMsPaintToolCursor(
  tool: ActiveToolMode,
  strokeColor: string,
  effectiveReadOnly: boolean
): string {
  if (effectiveReadOnly) return 'default';
  if (tool === 'pan') return 'grab';
  if (tool === 'select') return 'default';
  if (tool === 'text') return 'text';

  const safeHex = (strokeColor || '#0f172a').replace(/[^#a-zA-Z0-9(),.%-\s]/g, '');
  const toCursorUrl = (svg: string, hotX: number, hotY: number, fallback = 'auto') =>
    `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") ${hotX} ${hotY}, ${fallback}`;

  if (
    tool === 'pen' ||
    tool === 'charcoal' ||
    tool === 'stipple' ||
    tool === 'pixel_brush'
  ) {
    const bodyFill =
      tool === 'charcoal'
        ? '#475569'
        : tool === 'pixel_brush'
          ? '#6366f1'
          : '#fbbf24';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M11.2 1.5L14.5 4.8L5.5 13.8L1 15L2.2 10.5L11.2 1.5Z" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M11.2 1.5L14.5 4.8L12.8 6.5L9.5 3.2L11.2 1.5Z" fill="#f43f5e" stroke="#0f172a" stroke-width="0.9" stroke-linejoin="round"/>
      <path d="M9.5 3.2L12.8 6.5L5.5 13.8L2.2 10.5L9.5 3.2Z" fill="${bodyFill}" stroke="#0f172a" stroke-width="0.9" stroke-linejoin="round"/>
      <path d="M2.2 10.5L5.5 13.8L1 15L2.2 10.5Z" fill="#fde68a" stroke="#0f172a" stroke-width="0.9" stroke-linejoin="round"/>
      <path d="M1.5 13L3 14.5L1 15L1.5 13Z" fill="${safeHex}"/>
    </svg>`;
    return toCursorUrl(svg, 1, 15, 'auto');
  }

  if (
    tool === 'calligraphy' ||
    tool === 'watercolor' ||
    tool === 'airbrush' ||
    tool === 'oil_paint' ||
    tool === 'smudge_blend' ||
    tool === 'ink_splatter'
  ) {
    const handleFill =
      tool === 'airbrush'
        ? '#0ea5e9'
        : tool === 'watercolor'
          ? '#0d9488'
          : tool === 'oil_paint'
            ? '#d97706'
            : '#4f46e5';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M11.5 1.5L14.5 4.5L6.5 12.5L1 15L3.5 9.5L11.5 1.5Z" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M11.5 1.5L14.5 4.5L9.5 9.5L6.5 6.5L11.5 1.5Z" fill="${handleFill}" stroke="#0f172a" stroke-width="0.9" stroke-linejoin="round"/>
      <path d="M6.5 6.5L9.5 9.5L6.5 12.5L1 15L3.5 9.5L6.5 6.5Z" fill="${safeHex}" stroke="#0f172a" stroke-width="0.9" stroke-linejoin="round"/>
    </svg>`;
    return toCursorUrl(svg, 1, 15, 'auto');
  }

  if (tool === 'highlighter') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M10.5 1.5L14.5 5.5L7 13L3.5 13L3 9.5L10.5 1.5Z" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M10.5 1.5L14.5 5.5L7.5 12.5L3.5 8.5L10.5 1.5Z" fill="#f59e0b" stroke="#0f172a" stroke-width="0.9" stroke-linejoin="round"/>
      <path d="M3.5 8.5L7.5 12.5L4.5 14.5L1.5 11.5L3.5 8.5Z" fill="${safeHex}" stroke="#0f172a" stroke-width="0.9" stroke-linejoin="round"/>
    </svg>`;
    return toCursorUrl(svg, 2, 14, 'auto');
  }

  if (tool === 'tape') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <circle cx="9.5" cy="6.5" r="4.8" fill="#9333ea" stroke="#ffffff" stroke-width="1.4"/>
      <circle cx="9.5" cy="6.5" r="4.8" fill="#9333ea" stroke="#0f172a" stroke-width="0.9"/>
      <circle cx="9.5" cy="6.5" r="1.8" fill="#ffffff" stroke="#0f172a" stroke-width="0.8"/>
      <path d="M6 10L1.5 14.5L4.5 15L8 11.5" fill="#d8b4fe" stroke="#0f172a" stroke-width="0.9" stroke-linejoin="round"/>
    </svg>`;
    return toCursorUrl(svg, 2, 14, 'auto');
  }

  if (tool === 'bucket') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M8.5 2.5L14 8L8.5 13.5L3.5 8.5L8.5 2.5Z" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="M2.5 10C1.5 11.5 1.2 12.8 2.2 14.2C3.2 12.8 3.1 11.5 2.5 10Z" fill="${safeHex}" stroke="#ffffff" stroke-width="0.7"/>
    </svg>`;
    return toCursorUrl(svg, 2, 14, 'auto');
  }

  if (tool === 'eyedropper') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M10.5 2L14 5.5L12 7.5L8.5 4L10.5 2Z" fill="#0f172a" stroke="#ffffff" stroke-width="0.9"/>
      <path d="M8.5 4L12 7.5L4.5 14L1 15L2 11.5L8.5 4Z" fill="#f8fafc" stroke="#0f172a" stroke-width="1" stroke-linejoin="round"/>
      <circle cx="2" cy="14" r="1.3" fill="${safeHex}"/>
    </svg>`;
    return toCursorUrl(svg, 1, 15, 'auto');
  }

  if (tool === 'eraser' || tool === 'pixel_eraser') {
    const sz = tool === 'pixel_eraser' ? 8 : 11;
    const off = (16 - sz) / 2;
    const fill = tool === 'pixel_eraser' ? '#ffe4e6' : '#ffffff';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <rect x="${off - 0.8}" y="${off - 0.8}" width="${sz + 1.6}" height="${sz + 1.6}" rx="1" fill="none" stroke="#ffffff" stroke-width="1.2"/>
      <rect x="${off}" y="${off}" width="${sz}" height="${sz}" rx="0.8" fill="${fill}" stroke="#0f172a" stroke-width="1.2"/>
    </svg>`;
    return toCursorUrl(svg, 8, 8, 'auto');
  }

  if (tool === 'laser') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <circle cx="8" cy="8" r="5" fill="rgba(239,68,68,0.28)"/>
      <circle cx="8" cy="8" r="2.5" fill="#ef4444" stroke="#ffffff" stroke-width="1.1"/>
    </svg>`;
    return toCursorUrl(svg, 8, 8, 'auto');
  }

  return 'crosshair';
}

interface Props {
  strokes: SketchStroke[];
  readOnly?: boolean;
  onRequestUnlockEdit?: () => void;
  onChange: (nextStrokes: SketchStroke[]) => void;
}

const STUDIO_DROPDOWN_CLS =
  'fixed inset-x-2.5 bottom-2.5 sm:inset-x-auto sm:bottom-auto sm:absolute sm:top-full sm:mt-1.5 z-[140] max-h-[60dvh] sm:max-h-[75vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl';

export function SketchpadBlock({
  strokes,
  readOnly,
  onRequestUnlockEdit,
  onChange,
}: Props) {
  const safeStrokes = useMemo(() => sanitizeSketchStrokes(strokes), [strokes]);
  const drawnStrokes = useMemo(
    () => safeStrokes.filter((s) => !s.isBgCarrier),
    [safeStrokes]
  );
  const bgMeta = useMemo(() => {
    const found = safeStrokes.find(
      (s) => Boolean(s.bgImage) || Boolean(s.canvasBgColor)
    );
    return {
      url: found?.bgImage ?? '',
      opacity: found?.bgOpacity ?? 0.85,
      canvasBgColor: found?.canvasBgColor ?? '',
    };
  }, [safeStrokes]);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [localUnlock, setLocalUnlock] = useState(false);
  const effectiveReadOnly = Boolean(readOnly && !localUnlock);

  const openFullscreenToEdit = useCallback(() => {
    setLocalUnlock(true);
    if (readOnly) {
      onRequestUnlockEdit?.();
    }
    setIsFullscreen(true);
  }, [readOnly, onRequestUnlockEdit]);

  const [inlineHeight, setInlineHeight] = useState<InlineCanvasHeight>('original');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Measure actual SVG container dimensions so viewBox aspect ratio matches 1:1 (zero dead margins on left/right/top/bottom!)
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [canvasPixelSize, setCanvasPixelSize] = useState<{ w: number; h: number }>({
    w: 1000,
    h: 500,
  });

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const updateSize = () => {
      const target = svgRef.current;
      if (!target) return;
      const r = target.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        setCanvasPixelSize((prev) =>
          Math.abs(prev.w - r.width) > 2 || Math.abs(prev.h - r.height) > 2
            ? { w: Math.round(r.width), h: Math.round(r.height) }
            : prev
        );
      }
    };
    updateSize();
    const rafId = window.requestAnimationFrame(updateSize);
    const timerId = window.setTimeout(updateSize, 80);
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    vv?.addEventListener('resize', updateSize);
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timerId);
        vv?.removeEventListener('resize', updateSize);
        ro.disconnect();
      };
    }
    window.addEventListener('resize', updateSize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      vv?.removeEventListener('resize', updateSize);
      window.removeEventListener('resize', updateSize);
    };
  }, [isFullscreen, inlineHeight]);

  // Dynamic viewBox dimensions matching the exact container aspect ratio around center (500, 250)
  const dynamicViewBox = useMemo(() => {
    const aspect = Math.max(0.35, Math.min(4.5, canvasPixelSize.w / Math.max(1, canvasPixelSize.h)));
    const fullH = BASE_VIEW_H;
    const fullW = Math.round(fullH * aspect);
    const vw = fullW / zoom;
    const vh = fullH / zoom;
    const vx = BASE_CENTER_X - vw / 2 - pan.x;
    const vy = BASE_CENTER_Y - vh / 2 - pan.y;
    return {
      vx: Math.round(vx),
      vy: Math.round(vy),
      vw: Math.round(vw),
      vh: Math.round(vh),
      fullW,
      fullH,
      str: `${Math.round(vx)} ${Math.round(vy)} ${Math.round(vw)} ${Math.round(vh)}`,
    };
  }, [canvasPixelSize.w, canvasPixelSize.h, zoom, pan]);

  // MS Paint Color 1 (Foreground) & Color 2 (Fill / Secondary)
  const [color, setColor] = useState(MS_PAINT_PALETTE[0]);
  const [secondaryColor, setSecondaryColor] = useState('#fef08a');
  const [activeColorSlot, setActiveColorSlot] = useState<1 | 2>(1);

  // Brush, Opacity, Blend, Stabilizer & Symmetry state
  const [brush, setBrush] = useState(3);
  const [strokeOpacity, setStrokeOpacity] = useState(1);
  const [blendMode, setBlendMode] = useState<SketchBlendMode>('normal');
  const [stabilizer, setStabilizer] = useState<StabilizerLevel>('basic');
  const [symmetryMode, setSymmetryMode] = useState<SymmetryMode>('off');

  // Tool & sub-tool memory
  const [activeTool, setActiveTool] = useState<ActiveToolMode>('pen');
  const [lastBrushTool, setLastBrushTool] = useState<SketchToolKind>('pen');
  const [lastShapeTool, setLastShapeTool] = useState<SketchToolKind>('rect');
  const [dashKind, setDashKind] = useState<SketchDashKind>('solid');
  const [shapeFillMode, setShapeFillMode] = useState<'none' | 'translucent' | 'solid'>('none');
  const [smartShapes, setSmartShapes] = useState(false);

  // Krita Multi-Layer state (4 layers)
  const [activeLayerId, setActiveLayerId] = useState<number>(2);
  const [hiddenLayers, setHiddenLayers] = useState<Record<number, boolean>>({});

  // Canvas Guides & Paper
  const [paperKind, setPaperKind] = useState<CanvasPaperKind>('plain');
  const [revealedTapeSet, setRevealedTapeSet] = useState<Record<number, boolean>>({});
  const [showBgModal, setShowBgModal] = useState(false);
  const [bgUrlDraft, setBgUrlDraft] = useState('');

  // Unified dropdown popover state (only one open at a time, closes on outside click)
  const [openDropdown, setOpenDropdown] = useState<StudioDropdownId>(null);

  // Krita Right-Click Pop-up Palette on Canvas
  const [kritaPopupPalette, setKritaPopupPalette] = useState<{
    x: number;
    y: number;
  } | null>(null);

  // Undo / Redo history stacks
  const [historyPast, setHistoryPast] = useState<SketchStroke[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<SketchStroke[][]>([]);

  // Selection & Dragging state for 'select' tool
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const draggingSelectionRef = useRef<{
    idx: number;
    startPt: SketchPoint;
    origPoints: SketchPoint[];
  } | null>(null);

  // Pan dragging ref
  const draggingPanRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origPan: { x: number; y: number };
  } | null>(null);

  // Canvas Text Label Placement Modal
  const [textDraftModal, setTextDraftModal] = useState<{
    pt: SketchPoint;
    text: string;
    editIdx: number | null;
  } | null>(null);

  // Multi-Ruler & Stencil Guide System (Dedicated Rulers Dropdown)
  const [rulerMode, setRulerMode] = useState<RulerToolKind>('off');
  const [rulerAngle, setRulerAngle] = useState(0);
  const [rulerY, setRulerY] = useState(250);
  const [rulerRadius, setRulerRadius] = useState(110);

  // Custom Hex / RGB color input state
  const [customColorInput, setCustomColorInput] = useState(MS_PAINT_PALETTE[0]);

  // Ephemeral Laser Pointer trails
  const [laserTrails, setLaserTrails] = useState<LaserTrail[]>([]);

  // Cursor coordinate readout in status bar
  const [cursorCoords, setCursorCoords] = useState<SketchPoint | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const activePointerIdRef = useRef<number | null>(null);
  const activePointsRef = useRef<SketchPoint[]>([]);
  const shapeStartPtRef = useRef<SketchPoint | null>(null);
  const liveGroupRef = useRef<SVGGElement | null>(null);
  const [erasingDraft, setErasingDraft] = useState<SketchStroke[] | null>(null);
  const erasingDraftRef = useRef<{ strokes: SketchStroke[]; mutated: boolean } | null>(null);
  const renderedStrokes = erasingDraft ?? drawnStrokes;

  const flashStatus = useCallback((msg: string) => {
    setStatusFeedback(msg);
    window.setTimeout(() => {
      setStatusFeedback((cur) => (cur === msg ? null : cur));
    }, 2200);
  }, []);

  // Close open dropdown on outside click
  useEffect(() => {
    if (!openDropdown && !kritaPopupPalette) return;
    const onPointerDown = (e: globalThis.PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-studio-dropdown="true"]')) return;
      setOpenDropdown(null);
      setKritaPopupPalette(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [openDropdown, kritaPopupPalette]);

  // Fade out ephemeral laser pointer trails
  useEffect(() => {
    if (laserTrails.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setLaserTrails((prev) => prev.filter((t) => now - t.createdAt < 1500));
    }, 180);
    return () => window.clearInterval(timer);
  }, [laserTrails.length]);

  // Close Full Screen on Escape when no sub-popover is open
  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openDropdown || kritaPopupPalette) {
          setOpenDropdown(null);
          setKritaPopupPalette(null);
          return;
        }
        if (textDraftModal || showBgModal) {
          setTextDraftModal(null);
          setShowBgModal(false);
          return;
        }
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen, textDraftModal, showBgModal, openDropdown, kritaPopupPalette]);

  const commitWithBg = useCallback(
    (
      nextDrawn: SketchStroke[],
      nextBgUrl = bgMeta.url,
      nextBgOpacity = bgMeta.opacity,
      recordHistory = true,
      nextCanvasBgColor = bgMeta.canvasBgColor
    ) => {
      if (recordHistory) {
        setHistoryPast((prev) => [...prev.slice(-40), drawnStrokes]);
        setHistoryFuture([]);
      }
      const cleanDrawn = nextDrawn.map(
        ({ bgImage, bgOpacity, canvasBgColor, isBgCarrier, ...rest }) => rest
      );
      if (!nextBgUrl && !nextCanvasBgColor) {
        onChange(cleanDrawn);
        return;
      }
      if (cleanDrawn.length === 0) {
        onChange([
          {
            color: MS_PAINT_PALETTE[0],
            width: 1,
            points: [{ x: 0, y: 0 }],
            ...(nextBgUrl ? { bgImage: nextBgUrl, bgOpacity: nextBgOpacity } : {}),
            ...(nextCanvasBgColor ? { canvasBgColor: nextCanvasBgColor } : {}),
            isBgCarrier: true,
          },
        ]);
        return;
      }
      const [first, ...rest] = cleanDrawn;
      onChange([
        {
          ...first,
          ...(nextBgUrl ? { bgImage: nextBgUrl, bgOpacity: nextBgOpacity } : {}),
          ...(nextCanvasBgColor ? { canvasBgColor: nextCanvasBgColor } : {}),
        },
        ...rest,
      ]);
    },
    [bgMeta.canvasBgColor, bgMeta.opacity, bgMeta.url, drawnStrokes, onChange]
  );

  const handleUndo = useCallback(() => {
    if (effectiveReadOnly || historyPast.length === 0) {
      if (!effectiveReadOnly && drawnStrokes.length > 0 && historyPast.length === 0) {
        setHistoryFuture((f) => [drawnStrokes, ...f.slice(0, 40)]);
        commitWithBg(drawnStrokes.slice(0, -1), bgMeta.url, bgMeta.opacity, false);
      }
      return;
    }
    const prevStrokes = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [drawnStrokes, ...f.slice(0, 40)]);
    setSelectedIdx(null);
    commitWithBg(prevStrokes, bgMeta.url, bgMeta.opacity, false);
  }, [bgMeta.opacity, bgMeta.url, commitWithBg, drawnStrokes, effectiveReadOnly, historyPast]);

  const handleRedo = useCallback(() => {
    if (effectiveReadOnly || historyFuture.length === 0) return;
    const nextStrokes = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p.slice(-40), drawnStrokes]);
    setSelectedIdx(null);
    commitWithBg(nextStrokes, bgMeta.url, bgMeta.opacity, false);
  }, [bgMeta.opacity, bgMeta.url, commitWithBg, drawnStrokes, effectiveReadOnly, historyFuture]);

  const resetViewToOriginal = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const hasTapeStrokes = useMemo(
    () => drawnStrokes.some((s) => s.tool === 'tape'),
    [drawnStrokes]
  );

  const stats = useMemo(() => {
    let shapes = 0;
    let labels = 0;
    let ink = 0;
    for (const s of drawnStrokes) {
      if (s.tool === 'text' || s.text) labels++;
      else if (s.tool && GEOMETRIC_TOOLS.has(s.tool)) shapes++;
      else ink++;
    }
    return { total: drawnStrokes.length, ink, shapes, labels };
  }, [drawnStrokes]);

  const effectiveStrokeWidth = (tool: SketchToolKind, baseWidth: number): number => {
    if (tool === 'highlighter') return Math.max(14, baseWidth * 3.8);
    if (tool === 'watercolor') return Math.max(12, baseWidth * 3.2);
    if (tool === 'smudge_blend') return Math.max(11, baseWidth * 3.0);
    if (tool === 'oil_paint') return Math.max(6, Math.round(baseWidth * 2.1));
    if (tool === 'airbrush') return Math.max(10, baseWidth * 2.8);
    if (tool === 'tape') return Math.max(22, baseWidth * 5.5);
    if (tool === 'calligraphy' || tool === 'charcoal' || tool === 'ink_splatter') {
      return Math.max(2, Math.round(baseWidth * 1.4));
    }
    return baseWidth;
  };

  /**
   * Maps pointer coordinates to exact SVG coordinates using getScreenCTM().inverse()
   * and applies active Ruler / Protractor / Set-Square / Circle-Stencil / Pixel-Grid snapping.
   */
  const pointFrom = (event: PointerEvent<SVGSVGElement>): SketchPoint | null => {
    const svg = event.currentTarget;
    let nx = Number.NaN;
    let ny = Number.NaN;

    try {
      const ctm = svg.getScreenCTM();
      if (ctm) {
        const pt = svg.createSVGPoint();
        pt.x = event.clientX;
        pt.y = event.clientY;
        const transformed = pt.matrixTransform(ctm.inverse());
        nx = transformed.x;
        ny = transformed.y;
      }
    } catch {
      // Fallback to viewBox linear mapping if CTM fails
    }

    if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
      const rect = svg.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return null;
      nx = dynamicViewBox.vx + ((event.clientX - rect.left) / rect.width) * dynamicViewBox.vw;
      ny = dynamicViewBox.vy + ((event.clientY - rect.top) / rect.height) * dynamicViewBox.vh;
    }

    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;

    let pt: SketchPoint = {
      x: Math.round(Math.max(-2500, Math.min(4500, nx))),
      y: Math.round(Math.max(-2500, Math.min(4500, ny))),
    };

    if (activeTool === 'pixel_brush') {
      const gridStep = Math.max(4, brush * 2);
      pt = {
        x: Math.round(pt.x / gridStep) * gridStep,
        y: Math.round(pt.y / gridStep) * gridStep,
      };
    }

    // Multi-Ruler & Stencil Alignment when drawing with Brushes
    if (
      rulerMode !== 'off' &&
      BRUSH_TOOLS.has(activeTool as SketchToolKind) &&
      activeTool !== 'tape'
    ) {
      const cx = BASE_CENTER_X;
      const cy = rulerY;
      const rad = (rulerAngle * Math.PI) / 180;
      const dx = pt.x - cx;
      const dy = pt.y - cy;

      if (rulerMode === 'straight') {
        const perpDist = -dx * Math.sin(rad) + dy * Math.cos(rad);
        if (Math.abs(perpDist) <= 44) {
          const along = dx * Math.cos(rad) + dy * Math.sin(rad);
          const edgeOffset = perpDist >= 0 ? 18 : -18;
          pt = {
            x: Math.round(cx + along * Math.cos(rad) - edgeOffset * Math.sin(rad)),
            y: Math.round(cy + along * Math.sin(rad) + edgeOffset * Math.cos(rad)),
          };
        }
      } else if (rulerMode === 'parallel_grid') {
        const along = dx * Math.cos(rad) + dy * Math.sin(rad);
        const perpDist = -dx * Math.sin(rad) + dy * Math.cos(rad);
        const snappedPerp = Math.round(perpDist / 24) * 24;
        pt = {
          x: Math.round(cx + along * Math.cos(rad) - snappedPerp * Math.sin(rad)),
          y: Math.round(cy + along * Math.sin(rad) + snappedPerp * Math.cos(rad)),
        };
      } else if (rulerMode === 'circle_stencil') {
        const dist = Math.hypot(dx, dy);
        if (dist > 4) {
          const ringStep = Math.max(25, Math.round(rulerRadius / 3));
          const targetR =
            Math.abs(dist - rulerRadius) <= 32
              ? rulerRadius
              : Math.round(dist / ringStep) * ringStep;
          if (Math.abs(dist - targetR) <= 26 && targetR > 0) {
            pt = {
              x: Math.round(cx + (dx / dist) * targetR),
              y: Math.round(cy + (dy / dist) * targetR),
            };
          }
        }
      } else if (rulerMode === 'protractor') {
        const dist = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        if (Math.abs(dist - rulerRadius) <= 22) {
          pt = {
            x: Math.round(cx + Math.cos(ang) * rulerRadius),
            y: Math.round(cy + Math.sin(ang) * rulerRadius),
          };
        } else {
          const snapDeg = Math.round(((ang * 180) / Math.PI) / 15) * 15;
          const snapRad = (snapDeg * Math.PI) / 180;
          pt = {
            x: Math.round(cx + Math.cos(snapRad) * dist),
            y: Math.round(cy + Math.sin(snapRad) * dist),
          };
        }
      } else if (rulerMode === 'set_square') {
        const localX = dx * Math.cos(rad) + dy * Math.sin(rad);
        const localY = -dx * Math.sin(rad) + dy * Math.cos(rad);
        const size = 180;
        let sx = localX;
        let sy = localY;
        if (Math.abs(localX + 90) <= 24 && localY >= -110 && localY <= 90) {
          sx = -90;
        } else if (Math.abs(localY - 70) <= 24 && localX >= -110 && localX <= 110) {
          sy = 70;
        } else {
          const hypDist = (localX + 90 + (localY - 70 + size)) / Math.SQRT2;
          if (Math.abs(hypDist) <= 24) {
            const t = Math.max(0, Math.min(size, (localX + 90 + (70 - localY)) / 2));
            sx = -90 + t;
            sy = 70 - (size - t);
          }
        }
        pt = {
          x: Math.round(cx + sx * Math.cos(rad) - sy * Math.sin(rad)),
          y: Math.round(cy + sx * Math.sin(rad) + sy * Math.cos(rad)),
        };
      }
    }

    return pt;
  };

  const eraseStrokeNearPoint = (pt: SketchPoint, precisionPointMode = false) => {
    const sourceStrokes = erasingDraftRef.current?.strokes ?? drawnStrokes;
    const hitRadius = precisionPointMode ? Math.max(10, brush * 1.6) : 20;
    if (!precisionPointMode) {
      const next = sourceStrokes.filter((stroke) => {
        const sLayer = stroke.layerId ?? 2;
        if (hiddenLayers[sLayer]) return true;
        if (stroke.tool === 'text' || stroke.text) {
          const b = computeStrokeBounds(stroke);
          return !(pt.x >= b.minX && pt.x <= b.maxX && pt.y >= b.minY && pt.y <= b.maxY);
        }
        const effectiveThr =
          stroke.tool === 'tape'
            ? hitRadius + Math.max(stroke.width * 0.55, 14)
            : hitRadius + stroke.width * 0.65;
        return !strokeNearPoint(stroke, pt, effectiveThr);
      });
      if (next.length !== sourceStrokes.length) {
        setSelectedIdx(null);
        erasingDraftRef.current = { strokes: next, mutated: true };
        setErasingDraft(next);
      }
      return;
    }

    let mutated = false;
    const next: SketchStroke[] = [];
    for (const stroke of sourceStrokes) {
      const sLayer = stroke.layerId ?? 2;
      if (hiddenLayers[sLayer]) {
        next.push(stroke);
        continue;
      }
      if (stroke.tool === 'text' || (stroke.tool && GEOMETRIC_TOOLS.has(stroke.tool))) {
        const hit = strokeNearPoint(stroke, pt, hitRadius + stroke.width);
        if (hit) {
          mutated = true;
        } else {
          next.push(stroke);
        }
        continue;
      }
      const splitRadius =
        stroke.tool === 'tape'
          ? hitRadius + Math.max(stroke.width * 0.5, 12)
          : hitRadius + stroke.width * 0.6;
      const workingPts = strokeNearPoint(stroke, pt, splitRadius)
        ? densifyStrokePoints(stroke.points, 10)
        : stroke.points;
      let currentRun: SketchPoint[] = [];
      let strokeTouched = false;
      for (const sp of workingPts) {
        if (Math.hypot(sp.x - pt.x, sp.y - pt.y) <= splitRadius) {
          strokeTouched = true;
          mutated = true;
          if (currentRun.length >= 2) {
            next.push({ ...stroke, points: currentRun });
          }
          currentRun = [];
        } else {
          currentRun.push(sp);
        }
      }
      if (!strokeTouched) {
        next.push(stroke);
      } else if (currentRun.length >= 2) {
        next.push({ ...stroke, points: currentRun });
      }
    }
    if (mutated) {
      setSelectedIdx(null);
      erasingDraftRef.current = { strokes: next, mutated: true };
      setErasingDraft(next);
    }
  };

  const findStrokeAtPoint = (pt: SketchPoint): number | null => {
    for (const layerNum of [4, 3, 2, 1]) {
      if (hiddenLayers[layerNum]) continue;
      for (let i = drawnStrokes.length - 1; i >= 0; i--) {
        const s = drawnStrokes[i];
        const sLayer = s.layerId ?? 2;
        if (sLayer !== layerNum) continue;
        const b = computeStrokeBounds(s);
        if (pt.x >= b.minX && pt.x <= b.maxX && pt.y >= b.minY && pt.y <= b.maxY) {
          if (s.tool === 'text' || (s.tool && CLOSED_SHAPE_TOOLS.has(s.tool))) {
            return i;
          }
          if (strokeNearPoint(s, pt, Math.max(18, s.width * 0.65 + 12))) return i;
        }
      }
    }
    return null;
  };

  const updateLivePathDom = (points: SketchPoint[]) => {
    const groupEl = liveGroupRef.current;
    if (!groupEl) return;

    while (groupEl.firstChild) {
      groupEl.removeChild(groupEl.firstChild);
    }

    if (
      points.length === 0 ||
      activeTool === 'eraser' ||
      activeTool === 'pixel_eraser' ||
      activeTool === 'bucket' ||
      activeTool === 'eyedropper' ||
      activeTool === 'select' ||
      activeTool === 'pan' ||
      activeTool === 'text'
    ) {
      return;
    }

    const ns = 'http://www.w3.org/2000/svg';

    if (activeTool === 'laser') {
      const pEl = document.createElementNS(ns, 'path');
      pEl.setAttribute('d', buildSvgPath(points, true));
      pEl.setAttribute('fill', 'none');
      pEl.setAttribute('stroke', '#ef4444');
      pEl.setAttribute('stroke-width', '5');
      pEl.setAttribute('stroke-linecap', 'round');
      pEl.setAttribute('stroke-linejoin', 'round');
      groupEl.appendChild(pEl);
      return;
    }

    const drawTool: SketchToolKind = activeTool;
    const isGeom = GEOMETRIC_TOOLS.has(drawTool);
    const pointSets = isGeom
      ? [points]
      : buildSymmetryPointSets(points, symmetryMode, BASE_CENTER_X, BASE_CENTER_Y);

    const w = effectiveStrokeWidth(drawTool, brush);
    // CRITICAL FIX FOR SS2: Never apply quadratic Bezier smoothing to geometric shapes while dragging!
    const smooth =
      !isGeom &&
      drawTool !== 'pixel_brush' &&
      (drawTool === 'calligraphy' ||
        drawTool === 'watercolor' ||
        drawTool === 'airbrush' ||
        drawTool === 'smudge_blend' ||
        drawTool === 'oil_paint' ||
        stabilizer !== 'off');
    const baseOpacity =
      drawTool === 'highlighter'
        ? 0.36
        : drawTool === 'watercolor'
          ? 0.42
          : drawTool === 'smudge_blend'
            ? 0.58
            : drawTool === 'airbrush'
              ? 0.55
              : drawTool === 'tape'
                ? 0.94
                : strokeOpacity;
    const da = dashArrayFor(dashKind, w, drawTool);

    for (const pts of pointSets) {
      const pEl = document.createElementNS(ns, 'path');
      pEl.setAttribute('d', buildSvgPath(pts, smooth));
      pEl.setAttribute('stroke', color);
      pEl.setAttribute('stroke-width', String(w));
      pEl.setAttribute('stroke-opacity', String(baseOpacity));
      pEl.setAttribute(
        'stroke-linecap',
        drawTool === 'highlighter' || drawTool === 'pixel_brush' ? 'square' : 'round'
      );
      pEl.setAttribute(
        'stroke-linejoin',
        drawTool === 'pixel_brush' || isGeom ? 'miter' : 'round'
      );
      if (da && drawTool !== 'highlighter' && drawTool !== 'tape') {
        pEl.setAttribute('stroke-dasharray', da);
      }
      if (shapeFillMode !== 'none' && CLOSED_SHAPE_TOOLS.has(drawTool)) {
        pEl.setAttribute('fill', secondaryColor || color);
        pEl.setAttribute('fill-opacity', shapeFillMode === 'solid' ? '0.88' : '0.24');
      } else {
        pEl.setAttribute('fill', 'none');
      }
      groupEl.appendChild(pEl);
    }
  };

  const finishStroke = (event?: PointerEvent<SVGSVGElement>, commit = true) => {
    if (draggingPanRef.current) {
      draggingPanRef.current = null;
      return;
    }
    if (draggingSelectionRef.current) {
      draggingSelectionRef.current = null;
      return;
    }

    const pointerId = activePointerIdRef.current;
    if (pointerId === null) return;
    if (event && event.pointerId !== pointerId) return;

    if (event) {
      try {
        if (event.currentTarget.hasPointerCapture?.(pointerId)) {
          event.currentTarget.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }
    }

    const rawPts = activePointsRef.current;
    activePointerIdRef.current = null;
    activePointsRef.current = [];
    shapeStartPtRef.current = null;
    updateLivePathDom([]);

    if (erasingDraftRef.current) {
      const pendingErase = erasingDraftRef.current;
      erasingDraftRef.current = null;
      setErasingDraft(null);
      if (commit && pendingErase.mutated && !effectiveReadOnly) {
        commitWithBg(pendingErase.strokes);
      }
      return;
    }

    if (activeTool === 'laser') {
      if (rawPts.length > 1) {
        setLaserTrails((prev) => [
          ...prev,
          { id: Date.now() + Math.random(), points: rawPts, createdAt: Date.now() },
        ]);
      }
      return;
    }

    if (
      commit &&
      rawPts.length > 0 &&
      !effectiveReadOnly &&
      activeTool !== 'eraser' &&
      activeTool !== 'pixel_eraser' &&
      activeTool !== 'bucket' &&
      activeTool !== 'eyedropper' &&
      activeTool !== 'select' &&
      activeTool !== 'pan' &&
      activeTool !== 'text'
    ) {
      const drawTool: SketchToolKind = activeTool;
      const isGeom = GEOMETRIC_TOOLS.has(drawTool);
      const stabilizedPts =
        !isGeom && drawTool !== 'tape' && drawTool !== 'pixel_brush'
          ? applyKritaStabilizer(rawPts, stabilizer)
          : rawPts;
      const finalBasePts =
        !isGeom && smartShapes && drawTool !== 'tape' && drawTool !== 'pixel_brush'
          ? snapPointsToSmartShape(stabilizedPts)
          : stabilizedPts;

      const symmetrySets = isGeom
        ? [finalBasePts]
        : buildSymmetryPointSets(finalBasePts, symmetryMode, BASE_CENTER_X, BASE_CENTER_Y);

      const addedStrokes: SketchStroke[] = symmetrySets.map((pts) => ({
        color,
        width: effectiveStrokeWidth(drawTool, brush),
        points: pts,
        layerId: activeLayerId,
        ...(drawTool !== 'pen' ? { tool: drawTool } : {}),
        ...(strokeOpacity < 1 ? { opacity: strokeOpacity } : {}),
        ...(blendMode !== 'normal' ? { blendMode } : {}),
        ...(dashKind !== 'solid' && drawTool !== 'highlighter' && drawTool !== 'tape'
          ? { dash: dashKind }
          : {}),
        ...(shapeFillMode !== 'none' && CLOSED_SHAPE_TOOLS.has(drawTool)
          ? {
              filled: true,
              solidFill: shapeFillMode === 'solid',
              fillColor: secondaryColor || color,
            }
          : {}),
      }));

      const next: SketchStroke[] = [
        ...drawnStrokes,
        ...addedStrokes,
      ].slice(-MAX_STROKES);
      commitWithBg(next);
    }
  };

  const handleExportSvg = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const rawSvg = serializer.serializeToString(svgEl);
    const blob = new Blob([rawSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jivanlekh-art-studio-${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    setOpenDropdown(null);
    flashStatus('Exported SVG');
  };

  const handleExportPng = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const rawSvg = serializer.serializeToString(svgEl);
    const svgBlob = new Blob([rawSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = dynamicViewBox.fullW * 2;
      canvas.height = dynamicViewBox.fullH * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = bgMeta.canvasBgColor || '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `jivanlekh-art-studio-${Date.now()}.png`;
        a.click();
        flashStatus('Exported High-Res 2x PNG');
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
    setOpenDropdown(null);
  };

  const handleDeleteSelected = () => {
    if (effectiveReadOnly || selectedIdx === null || !drawnStrokes[selectedIdx]) return;
    const next = drawnStrokes.filter((_, i) => i !== selectedIdx);
    setSelectedIdx(null);
    commitWithBg(next);
  };

  const handleDuplicateSelected = () => {
    if (effectiveReadOnly || selectedIdx === null || !drawnStrokes[selectedIdx]) return;
    const target = drawnStrokes[selectedIdx];
    const shifted: SketchStroke = {
      ...target,
      points: target.points.map((pt) => ({
        x: pt.x + 24,
        y: pt.y + 24,
      })),
    };
    const next = [...drawnStrokes, shifted];
    commitWithBg(next);
    setSelectedIdx(next.length - 1);
  };

  const handleFlipSelected = (axis: 'h' | 'v') => {
    if (effectiveReadOnly || selectedIdx === null || !drawnStrokes[selectedIdx]) return;
    const target = drawnStrokes[selectedIdx];
    const b = computeStrokeBounds(target);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const next = drawnStrokes.map((st, idx) =>
      idx === selectedIdx
        ? {
            ...st,
            points: st.points.map((p) => ({
              x: axis === 'h' ? Math.round(2 * cx - p.x) : p.x,
              y: axis === 'v' ? Math.round(2 * cy - p.y) : p.y,
            })),
          }
        : st
    );
    commitWithBg(next);
  };

  const handleRotateSelected90 = () => {
    if (effectiveReadOnly || selectedIdx === null || !drawnStrokes[selectedIdx]) return;
    const target = drawnStrokes[selectedIdx];
    const b = computeStrokeBounds(target);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const next = drawnStrokes.map((st, idx) =>
      idx === selectedIdx
        ? {
            ...st,
            points: st.points.map((p) => {
              const dx = p.x - cx;
              const dy = p.y - cy;
              return {
                x: Math.round(cx - dy),
                y: Math.round(cy + dx),
              };
            }),
          }
        : st
    );
    commitWithBg(next);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (effectiveReadOnly) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }
    if (
      (e.key === 'Delete' || e.key === 'Backspace') &&
      selectedIdx !== null &&
      !textDraftModal &&
      !showBgModal
    ) {
      e.preventDefault();
      handleDeleteSelected();
    }
  };

  const handleWheel = (e: WheelEvent<SVGSVGElement>) => {
    if (!e.ctrlKey && !e.metaKey && !isFullscreen) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.max(0.5, Math.min(3.5, Number((z * factor).toFixed(2)))));
  };

  const selectedStroke =
    selectedIdx !== null && drawnStrokes[selectedIdx]
      ? drawnStrokes[selectedIdx]
      : null;
  const selectedBounds = useMemo(
    () => (selectedStroke ? computeStrokeBounds(selectedStroke) : null),
    [selectedStroke]
  );

  const isBrushActive =
    typeof activeTool === 'string' && BRUSH_TOOLS.has(activeTool as SketchToolKind);
  const isGeometricActive =
    typeof activeTool === 'string' && GEOMETRIC_TOOLS.has(activeTool as SketchToolKind);

  const activeBrushMeta =
    BRUSH_PRESETS.find((b) => b.id === (isBrushActive ? activeTool : lastBrushTool)) ||
    BRUSH_PRESETS[0];
  const activeShapeMeta =
    SHAPE_PRESETS.find((s) => s.id === (isGeometricActive ? activeTool : lastShapeTool)) ||
    SHAPE_PRESETS[4];
  const activeSymmetryMeta =
    SYMMETRY_PRESETS.find((s) => s.id === symmetryMode) || SYMMETRY_PRESETS[0];
  const activeRulerMeta =
    RULER_PRESETS.find((r) => r.id === rulerMode) || RULER_PRESETS[0];

  const inlineHeightClass =
    inlineHeight === 'compact'
      ? 'h-44 sm:h-48'
      : inlineHeight === 'tall'
        ? 'h-80 sm:h-96'
        : 'h-60 sm:h-72';

  const applyColorChoice = (hex: string) => {
    setCustomColorInput(hex);
    if (activeColorSlot === 2) {
      setSecondaryColor(hex);
    } else {
      setColor(hex);
      if (selectedIdx !== null && drawnStrokes[selectedIdx]) {
        const next = drawnStrokes.map((st, idx) =>
          idx === selectedIdx ? { ...st, color: hex } : st
        );
        commitWithBg(next);
      }
    }
  };

  const sketchpadShell = (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      data-no-drawer-swipe="true"
      data-sketchpad-root="true"
      className={`${
        isFullscreen
          ? 'fixed inset-0 sm:inset-3 z-[120] h-[100dvh] sm:h-auto rounded-none sm:rounded-xl bg-slate-50 dark:bg-slate-900 shadow-2xl flex flex-col p-2 sm:p-2.5 gap-1.5 sm:gap-2'
          : 'my-1.5 relative flex flex-col rounded-xl bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-md p-2.5 gap-2'
      } border border-slate-200 dark:border-slate-800 outline-none overflow-visible`}
    >
      {/* Top Studio Header & Ribbon Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 shrink-0">
        {/* Left: Studio Brand Title / Switcher Dropdown + Stats */}
        <div className="flex items-center gap-1.5 min-w-0">
          <Palette className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
            <span className="sm:hidden">Art Studio</span>
            <span className="hidden sm:inline">Paint & Krita Art Studio</span>
          </span>
          <span className="text-[10.5px] font-medium text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
            · {stats.total} {stats.total === 1 ? 'element' : 'elements'}
            {symmetryMode !== 'off' ? ` · Symmetry: ${symmetryMode}` : ''}
          </span>
          {hasTapeStrokes && (
            <button
              type="button"
              onClick={() => {
                const anyHidden = drawnStrokes.some(
                  (s, idx) => s.tool === 'tape' && !revealedTapeSet[idx]
                );
                if (anyHidden) {
                  const next: Record<number, boolean> = {};
                  drawnStrokes.forEach((s, idx) => {
                    if (s.tool === 'tape') next[idx] = true;
                  });
                  setRevealedTapeSet(next);
                } else {
                  setRevealedTapeSet({});
                }
              }}
              className="h-5 px-1.5 rounded bg-purple-100 dark:bg-purple-950/70 text-[10px] font-semibold text-purple-700 dark:text-purple-300 inline-flex items-center gap-1"
            >
              <Eye className="w-2.5 h-2.5" />
              <span>Peek Tape</span>
            </button>
          )}
          {statusFeedback && (
            <span className="text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              · {statusFeedback}
            </span>
          )}
        </div>

        {/* Right: Inline View Controls OR Full Screen Paint + Krita Ribbon */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!effectiveReadOnly && (
            <>
              {/* 1. Select Tool */}
              <button
                type="button"
                title="Select, move, flip, rotate, recolor, or delete elements"
                onClick={() => {
                  setActiveTool('select');
                  setOpenDropdown(null);
                }}
                className={`h-7 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  activeTool === 'select'
                    ? 'border-sky-600 bg-sky-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <MousePointer className="w-3 h-3" />
                <span className="hidden sm:inline">Select</span>
              </button>

              {/* 2. Brushes & Pens Dropdown (12 MS Paint + Krita Brush Engines with Visual Stroke Previews) */}
              <div className="relative" data-studio-dropdown="true">
                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
                  <button
                    type="button"
                    title={`Active Brush: ${activeBrushMeta.label}`}
                    onClick={() => {
                      setSelectedIdx(null);
                      setActiveTool(lastBrushTool);
                    }}
                    className={`h-7 px-2 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      isBrushActive
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Pencil className="w-3 h-3 shrink-0" />
                    <BrushVisualPreview tool={activeBrushMeta.id} />
                    <span>{activeBrushMeta.shortLabel}</span>
                  </button>
                  <button
                    type="button"
                    title="Choose from 12 MS Paint & Krita Brush Engines"
                    onClick={() =>
                      setOpenDropdown((cur) => (cur === 'brushes' ? null : 'brushes'))
                    }
                    className={`h-7 px-1.5 border-l border-slate-200 dark:border-slate-700 inline-flex items-center justify-center transition-colors ${
                      openDropdown === 'brushes'
                        ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                        : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                </div>

                {openDropdown === 'brushes' && (
                  <div className={`${STUDIO_DROPDOWN_CLS} sm:left-0 sm:w-80 p-2 space-y-1`}>
                    <div className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                      <span>MS Paint & Krita Brushes</span>
                      <div className="inline-flex items-center gap-2">
                        <span>12 Engines</span>
                        <button
                          type="button"
                          onClick={() => setOpenDropdown(null)}
                          className="sm:hidden p-0.5 rounded text-slate-400 hover:text-slate-700"
                          aria-label="Close brushes menu"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {BRUSH_PRESETS.map((b) => {
                      const active = activeTool === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            setSelectedIdx(null);
                            setLastBrushTool(b.id);
                            setActiveTool(b.id);
                            setOpenDropdown(null);
                          }}
                          className={`w-full px-2 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-8 h-6 rounded-md flex items-center justify-center shrink-0 border ${
                                active
                                  ? 'border-white/25 bg-white/10 dark:border-slate-900/20 dark:bg-slate-900/10'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                              }`}
                            >
                              <BrushVisualPreview tool={b.id} />
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{b.label}</div>
                              <div
                                className={`text-[10px] truncate ${
                                  active
                                    ? 'text-slate-300 dark:text-slate-600'
                                    : 'text-slate-400'
                                }`}
                              >
                                {b.desc}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                              active
                                ? 'bg-white/20 text-white dark:bg-slate-900/20 dark:text-slate-900'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {b.badge}
                          </span>
                        </button>
                      );
                    })}
                    <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800 px-1 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Study Tape Colors
                      </div>
                      <div className="flex items-center gap-1 flex-wrap">
                        {SKETCH_TAPE_COLORS.map((tc) => (
                          <button
                            key={tc}
                            type="button"
                            onClick={() => {
                              setActiveColorSlot(1);
                              setColor(tc);
                              setLastBrushTool('tape');
                              setActiveTool('tape');
                            }}
                            title={`Use ${tc} Study Tape`}
                            className={`w-5 h-5 rounded-full border transition-transform hover:scale-110 ${
                              activeTool === 'tape' && color === tc
                                ? 'ring-2 ring-amber-500 border-white scale-110'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                            style={{ backgroundColor: tc }}
                          />
                        ))}
                        <CustomColorCodeButton
                          size="xs"
                          shape="circle"
                          value={color}
                          label="Custom Study Tape color code"
                          onChange={(hex) => {
                            setActiveColorSlot(1);
                            setColor(hex);
                            setLastBrushTool('tape');
                            setActiveTool('tape');
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Geometric Shapes Dropdown (13 MS Paint Shapes with Visual Shape Icons) */}
              <div className="relative" data-studio-dropdown="true">
                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
                  <button
                    type="button"
                    title={`Draw Shape: ${activeShapeMeta.label}`}
                    onClick={() => {
                      setSelectedIdx(null);
                      setActiveTool(lastShapeTool);
                    }}
                    className={`h-7 px-2 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      isGeometricActive
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <ShapeVisualIcon tool={activeShapeMeta.id} />
                    <span>{activeShapeMeta.shortLabel}</span>
                  </button>
                  <button
                    type="button"
                    title="Select geometric shape, outline dash, or shape fill mode"
                    onClick={() =>
                      setOpenDropdown((cur) => (cur === 'shapes' ? null : 'shapes'))
                    }
                    className={`h-7 px-1.5 border-l border-slate-200 dark:border-slate-700 inline-flex items-center justify-center transition-colors ${
                      openDropdown === 'shapes'
                        ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                </div>

                {openDropdown === 'shapes' && (
                  <div className={`${STUDIO_DROPDOWN_CLS} sm:right-0 sm:w-76 p-2.5 space-y-2.5`}>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                      <span>MS Paint Geometric Shapes</span>
                      <button
                        type="button"
                        onClick={() => setOpenDropdown(null)}
                        className="sm:hidden p-0.5 rounded text-slate-400 hover:text-slate-700"
                        aria-label="Close shapes menu"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {SHAPE_PRESETS.map((sh) => {
                        const active = activeTool === sh.id;
                        return (
                          <button
                            key={sh.id}
                            type="button"
                            onClick={() => {
                              setSelectedIdx(null);
                              setLastShapeTool(sh.id);
                              setActiveTool(sh.id);
                              setOpenDropdown(null);
                            }}
                            className={`h-7 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                              active
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <ShapeVisualIcon tool={sh.id} />
                            <span className="truncate">{sh.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold text-slate-500">
                          Outline
                        </span>
                        <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
                          {(['solid', 'dashed', 'dotted'] as const).map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setDashKind(d)}
                              className={`h-5 px-2 rounded text-[10px] font-semibold capitalize ${
                                dashKind === d
                                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                                  : 'text-slate-500'
                              }`}
                            >
                              {d}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold text-slate-500">
                          Shape Fill (Color 2)
                        </span>
                        <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
                          {(
                            [
                              ['none', 'None'],
                              ['translucent', 'Soft'],
                              ['solid', 'Solid'],
                            ] as const
                          ).map(([id, lbl]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setShapeFillMode(id)}
                              className={`h-5 px-2 rounded text-[10px] font-semibold ${
                                shapeFillMode === id
                                  ? 'bg-emerald-600 text-white'
                                  : 'text-slate-500'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSmartShapes((v) => !v)}
                        className={`w-full h-7 px-2 rounded-lg border text-[10.5px] font-semibold inline-flex items-center justify-between ${
                          smartShapes
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Sparkles className="w-3 h-3" />
                          <span>Auto-Snap Freehand Shapes</span>
                        </span>
                        <span>{smartShapes ? 'ON' : 'OFF'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 4. MS Paint Paint Bucket, Eyedropper, Text, Laser & Eraser Dropdown */}
              <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5 gap-0.5">
                <button
                  type="button"
                  title="MS Paint Flood Fill Bucket (click inside a shape to fill it, or click canvas background to tint background)"
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool('bucket');
                    setOpenDropdown(null);
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'bucket'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <PaintBucket className="w-3 h-3" />
                  <span className="hidden md:inline">Fill</span>
                </button>

                <button
                  type="button"
                  title="Color Picker: Tap any stroke or background color on canvas to copy it"
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool('eyedropper');
                    setOpenDropdown(null);
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'eyedropper'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Pipette className="w-3 h-3" />
                  <span className="hidden lg:inline">Pick</span>
                </button>

                <button
                  type="button"
                  title="Canvas Text Label (click anywhere on canvas to type)"
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool('text');
                    setOpenDropdown(null);
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'text'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Type className="w-3 h-3" />
                  <span className="hidden md:inline">Text</span>
                </button>

                <button
                  type="button"
                  title="Presentation Laser Pointer"
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool('laser');
                    setOpenDropdown(null);
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'laser'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Flame className="w-3 h-3" />
                </button>

                {/* Eraser Dropdown */}
                <div className="relative" data-studio-dropdown="true">
                  <div className="inline-flex items-center">
                    <button
                      type="button"
                      title="MS Paint Rubber Eraser"
                      onClick={() => {
                        setSelectedIdx(null);
                        setActiveTool((cur) =>
                          cur === 'pixel_eraser' || cur === 'eraser'
                            ? cur
                            : 'pixel_eraser'
                        );
                      }}
                      className={`h-6 px-1.5 rounded-l-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                        activeTool === 'eraser' || activeTool === 'pixel_eraser'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Eraser className="w-3 h-3" />
                      <span className="hidden lg:inline">
                        {activeTool === 'eraser' ? 'Stroke' : 'Eraser'}
                      </span>
                    </button>
                    <button
                      type="button"
                      title="Eraser options"
                      onClick={() =>
                        setOpenDropdown((cur) => (cur === 'eraser' ? null : 'eraser'))
                      }
                      className="h-6 px-1 rounded-r-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center"
                    >
                      <ChevronDown className="w-2.5 h-2.5" />
                    </button>
                  </div>

                  {openDropdown === 'eraser' && (
                    <div className={`${STUDIO_DROPDOWN_CLS} sm:right-0 sm:w-60 p-2 space-y-1`}>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTool('pixel_eraser');
                          setOpenDropdown(null);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold ${
                          activeTool === 'pixel_eraser'
                            ? 'bg-rose-600 text-white'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <div>MS Paint Precision Rubber Eraser</div>
                        <div className="text-[10px] opacity-80 font-normal">
                          Erases exact points inside the white eraser box
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTool('eraser');
                          setOpenDropdown(null);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold ${
                          activeTool === 'eraser'
                            ? 'bg-rose-600 text-white'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <div>Whole-Stroke Object Eraser</div>
                        <div className="text-[10px] opacity-80 font-normal">
                          Deletes entire touched stroke or shape
                        </div>
                      </button>
                      <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            commitWithBg([], bgMeta.url, bgMeta.opacity, true, '');
                            setOpenDropdown(null);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          Clear Entire Canvas
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 5. Brush Size, Opacity, Blend & Krita Stabilizer Dropdown */}
              <div className="relative" data-studio-dropdown="true">
                <button
                  type="button"
                  title="Brush Size, Opacity, Blend Mode & Krita Stabilizer"
                  onClick={() =>
                    setOpenDropdown((cur) => (cur === 'size' ? null : 'size'))
                  }
                  className={`h-7 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    openDropdown === 'size'
                      ? 'border-purple-500 bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Sliders className="w-3 h-3" />
                  <span>{brush}px</span>
                  {strokeOpacity < 1 && (
                    <span className="text-[10px] text-slate-400">
                      · {Math.round(strokeOpacity * 100)}%
                    </span>
                  )}
                  <ChevronDown className="w-3 h-3 text-slate-400" />
                </button>

                {openDropdown === 'size' && (
                  <div className={`${STUDIO_DROPDOWN_CLS} sm:right-0 sm:w-72 p-3 space-y-3`}>
                    <div>
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        <span>Brush Size</span>
                        <span className="font-mono">{brush}px</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={48}
                        value={brush}
                        onChange={(e) => setBrush(Number(e.target.value))}
                        className="w-full accent-purple-600"
                      />
                      <div className="grid grid-cols-6 gap-1 mt-1.5">
                        {[1, 2, 3, 5, 8, 14, 22, 32, 44].slice(0, 6).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setBrush(sz)}
                            className={`h-6 rounded text-[10px] font-semibold ${
                              brush === sz
                                ? 'bg-purple-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {sz}px
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        <span>Krita Brush Opacity</span>
                        <span className="font-mono">{Math.round(strokeOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={strokeOpacity}
                        onChange={(e) => setStrokeOpacity(Number(e.target.value))}
                        className="w-full accent-purple-600"
                      />
                    </div>

                    <div>
                      <div className="text-[10.5px] font-semibold text-slate-500 mb-1">
                        Krita Brush Stabilizer (Line Smoothing)
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['off', 'Raw'],
                            ['basic', 'Smooth'],
                            ['weighted', 'Stabilizer'],
                          ] as const
                        ).map(([id, lbl]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setStabilizer(id)}
                            className={`h-6 rounded text-[10.5px] font-semibold ${
                              stabilizer === id
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-semibold text-slate-500 mb-1">
                        Krita Blend Mode
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {(['normal', 'multiply', 'screen', 'overlay'] as const).map((bm) => (
                          <button
                            key={bm}
                            type="button"
                            onClick={() => setBlendMode(bm)}
                            className={`h-6 rounded text-[10px] font-semibold capitalize ${
                              blendMode === bm
                                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {bm}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 6. Krita Mirror & Mandala Symmetry Dropdown (with Visual Mandala Icons) */}
              <div className="relative" data-studio-dropdown="true">
                <button
                  type="button"
                  title="Krita Mirror & Mandala Multibrush Symmetry"
                  onClick={() =>
                    setOpenDropdown((cur) => (cur === 'symmetry' ? null : 'symmetry'))
                  }
                  className={`h-7 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    symmetryMode !== 'off'
                      ? 'border-pink-500 bg-pink-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <SymmetryVisualIcon mode={symmetryMode} />
                  <span className="hidden md:inline">{activeSymmetryMeta.shortLabel}</span>
                  <ChevronDown className="w-3 h-3 opacity-75" />
                </button>

                {openDropdown === 'symmetry' && (
                  <div className={`${STUDIO_DROPDOWN_CLS} sm:right-0 sm:w-72 p-2 space-y-1`}>
                    <div className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Krita Mirror & Mandala Symmetry
                    </div>
                    {SYMMETRY_PRESETS.map((sym) => {
                      const active = symmetryMode === sym.id;
                      return (
                        <button
                          key={sym.id}
                          type="button"
                          onClick={() => {
                            setSymmetryMode(sym.id);
                            setOpenDropdown(null);
                          }}
                          className={`w-full px-2 py-1.5 rounded-lg text-left flex items-center gap-2.5 transition-colors ${
                            active
                              ? 'bg-pink-600 text-white'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border ${
                              active
                                ? 'border-white/25 bg-white/15'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                            }`}
                          >
                            <SymmetryVisualIcon mode={sym.id} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{sym.label}</div>
                            <div className="text-[10px] opacity-80 truncate">{sym.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 6b. Dedicated Rulers & Drafting Stencils Dropdown (Unmerged from Paper Grid) */}
              <div className="relative" data-studio-dropdown="true">
                <button
                  type="button"
                  title="Drafting Rulers, Protractor, Set Square & Circle Stencils"
                  onClick={() =>
                    setOpenDropdown((cur) => (cur === 'rulers' ? null : 'rulers'))
                  }
                  className={`h-7 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    rulerMode !== 'off'
                      ? 'border-amber-500 bg-amber-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <RulerVisualIcon kind={rulerMode} />
                  <span className="hidden md:inline">{activeRulerMeta.shortLabel}</span>
                  <ChevronDown className="w-3 h-3 opacity-75" />
                </button>

                {openDropdown === 'rulers' && (
                  <div className={`${STUDIO_DROPDOWN_CLS} sm:right-0 sm:w-76 p-2 space-y-1`}>
                    <div className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                      <span>Drafting Rulers & Stencils</span>
                      <span>5 Tools</span>
                    </div>
                    {RULER_PRESETS.map((rl) => {
                      const active = rulerMode === rl.id;
                      return (
                        <button
                          key={rl.id}
                          type="button"
                          onClick={() => {
                            setRulerMode(rl.id);
                            setOpenDropdown(null);
                          }}
                          className={`w-full px-2 py-1.5 rounded-lg text-left flex items-center gap-2.5 transition-colors ${
                            active
                              ? 'bg-amber-600 text-white'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border ${
                              active
                                ? 'border-white/25 bg-white/15'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                            }`}
                          >
                            <RulerVisualIcon kind={rl.id} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{rl.label}</div>
                            <div className="text-[10px] opacity-80 truncate">{rl.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 7. Krita Multi-Layer Stack Dropdown */}
              <div className="relative" data-studio-dropdown="true">
                <button
                  type="button"
                  title="Krita Multi-Layer Stack Manager"
                  onClick={() =>
                    setOpenDropdown((cur) => (cur === 'layers' ? null : 'layers'))
                  }
                  className={`h-7 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    openDropdown === 'layers'
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>L{activeLayerId}</span>
                  <ChevronDown className="w-3 h-3 text-slate-400" />
                </button>

                {openDropdown === 'layers' && (
                  <div className={`${STUDIO_DROPDOWN_CLS} sm:right-0 sm:w-72 p-2.5 space-y-1.5`}>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                      <span>Krita Layer Stack</span>
                      <span>Active: Layer {activeLayerId}</span>
                    </div>
                    {[...LAYER_DEFS].reverse().map((layer) => {
                      const isHidden = Boolean(hiddenLayers[layer.id]);
                      const isActive = activeLayerId === layer.id;
                      const count = drawnStrokes.filter(
                        (s) => (s.layerId ?? 2) === layer.id
                      ).length;
                      return (
                        <div
                          key={layer.id}
                          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border ${
                            isActive
                              ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/50'
                              : 'border-slate-200/70 dark:border-slate-800'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setActiveLayerId(layer.id);
                              setHiddenLayers((prev) => ({ ...prev, [layer.id]: false }));
                            }}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {layer.name}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {count} {count === 1 ? 'stroke' : 'strokes'}
                            </div>
                          </button>
                          <button
                            type="button"
                            title={isHidden ? 'Show layer' : 'Hide layer'}
                            onClick={() =>
                              setHiddenLayers((prev) => ({
                                ...prev,
                                [layer.id]: !prev[layer.id],
                              }))
                            }
                            className="w-6 h-6 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
                          >
                            {isHidden ? (
                              <EyeOff className="w-3.5 h-3.5 text-rose-500" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {count > 0 && (
                            <button
                              type="button"
                              title={`Clear ${layer.name}`}
                              onClick={() => {
                                const kept = drawnStrokes.filter(
                                  (s) => (s.layerId ?? 2) !== layer.id
                                );
                                commitWithBg(kept);
                              }}
                              className="w-6 h-6 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center text-rose-500"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 8. Paper Grids, Perspective Guides & Overlay Dropdown (Rulers unmerged to dedicated button) */}
              <div className="relative" data-studio-dropdown="true">
                <button
                  type="button"
                  title="Canvas Paper Grids, Krita Perspective Assistants & Slide Overlay"
                  onClick={() =>
                    setOpenDropdown((cur) => (cur === 'paper' ? null : 'paper'))
                  }
                  className={`h-7 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    openDropdown === 'paper' || paperKind !== 'plain' || Boolean(bgMeta.url)
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Grid className="w-3 h-3" />
                  <span className="hidden md:inline capitalize">{paperKind}</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>

                {openDropdown === 'paper' && (
                  <div className={`${STUDIO_DROPDOWN_CLS} sm:right-0 sm:w-72 p-2.5 space-y-2.5`}>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Paper Grids & Krita Painting Assistants
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['plain', 'Plain Canvas'],
                          ['grid', 'Square Grid'],
                          ['dots', 'Dot Matrix'],
                          ['ruled', 'Ruled Notebook'],
                          ['isometric', '3D Isometric'],
                          ['cornell', 'Cornell Sheet'],
                          ['perspective', '2-Pt Perspective'],
                          ['thirds', 'Rule of Thirds'],
                        ] as const
                      ).map(([id, lbl]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setPaperKind(id)}
                          className={`h-7 px-2 rounded-lg text-[11px] font-semibold text-left ${
                            paperKind === id
                              ? 'bg-amber-600 text-white'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowBgModal((v) => !v);
                          setOpenDropdown(null);
                        }}
                        className={`w-full h-7 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-between ${
                          showBgModal || bgMeta.url
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>Reference Image / Slide Overlay</span>
                        </span>
                        <span>{bgMeta.url ? 'Active' : 'Upload'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 9. MS Paint Color 1 / Color 2 Swatches + Full Palette & Hex/RGB Color Code Dropdown */}
              <div className="relative" data-studio-dropdown="true">
                <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                  <button
                    type="button"
                    title="Color 1 (Primary Foreground Stroke Color)"
                    onClick={() => {
                      setActiveColorSlot(1);
                      setCustomColorInput(color);
                    }}
                    className={`h-6 px-1.5 rounded inline-flex items-center gap-1 text-[10px] font-bold ${
                      activeColorSlot === 1
                        ? 'ring-2 ring-purple-500 bg-slate-100 dark:bg-slate-700'
                        : 'opacity-80'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600"
                      style={{ backgroundColor: color }}
                    />
                    <span className="hidden xl:inline">C1</span>
                  </button>
                  <button
                    type="button"
                    title="Color 2 (Secondary Shape Fill / Canvas Background Color)"
                    onClick={() => {
                      setActiveColorSlot(2);
                      setCustomColorInput(secondaryColor);
                    }}
                    className={`h-6 px-1.5 rounded inline-flex items-center gap-1 text-[10px] font-bold ${
                      activeColorSlot === 2
                        ? 'ring-2 ring-purple-500 bg-slate-100 dark:bg-slate-700'
                        : 'opacity-80'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600"
                      style={{ backgroundColor: secondaryColor }}
                    />
                    <span className="hidden xl:inline">C2</span>
                  </button>
                  <div className="hidden sm:flex items-center gap-1 px-1">
                    {MS_PAINT_PALETTE.slice(0, 8).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => applyColorChoice(c)}
                        className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 transition-transform hover:scale-110"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <CustomColorCodeButton
                      size="xs"
                      shape="circle"
                      value={activeColorSlot === 1 ? color : secondaryColor}
                      label={`Insert custom color code for Color ${activeColorSlot}`}
                      onChange={(hex) => applyColorChoice(hex)}
                    />
                  </div>
                  <button
                    type="button"
                    title="Open full MS Paint 28-color palette, color code input & custom color wheel"
                    onClick={() => {
                      setCustomColorInput(activeColorSlot === 1 ? color : secondaryColor);
                      setOpenDropdown((cur) => (cur === 'colors' ? null : 'colors'));
                    }}
                    className="h-6 px-1.5 rounded text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-0.5"
                  >
                    <Palette className="w-3 h-3" />
                    <ChevronDown className="w-2.5 h-2.5" />
                  </button>
                </div>

                {openDropdown === 'colors' && (
                  <div className={`${STUDIO_DROPDOWN_CLS} sm:right-0 sm:w-76 p-3 space-y-2.5`}>
                    <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                      <span>MS Paint Color Palette</span>
                      <span>Editing Color {activeColorSlot}</span>
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {MS_PAINT_PALETTE.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => applyColorChoice(c)}
                          className={`w-7 h-7 rounded-lg border transition-transform hover:scale-105 ${
                            (activeColorSlot === 1 ? color : secondaryColor) === c
                              ? 'ring-2 ring-purple-600 border-white'
                              : 'border-slate-300 dark:border-slate-700'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>

                    {/* Custom Color Code Input (#HEX or rgb(r,g,b)) */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const parsed = normalizeCustomColorCode(customColorInput);
                        if (parsed) {
                          applyColorChoice(parsed);
                          flashStatus(`Applied color ${parsed}`);
                        } else {
                          flashStatus('Enter valid #HEX or rgb(r,g,b)');
                        }
                      }}
                      className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1"
                    >
                      <div className="text-[10px] font-semibold text-slate-500 flex items-center justify-between">
                        <span>Custom Color Code (Hex / RGB)</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {activeColorSlot === 1 ? color : secondaryColor}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-600 shrink-0"
                          style={{
                            backgroundColor:
                              normalizeCustomColorCode(customColorInput) ||
                              (activeColorSlot === 1 ? color : secondaryColor),
                          }}
                        />
                        <input
                          type="text"
                          value={customColorInput}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCustomColorInput(val);
                            const liveHex = normalizeCustomColorCode(val);
                            if (liveHex && val.trim().length >= 4) {
                              if (activeColorSlot === 2) setSecondaryColor(liveHex);
                              else setColor(liveHex);
                            }
                          }}
                          placeholder="#ff5500 or rgb(255,85,0)"
                          className="flex-1 h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-800 dark:text-slate-100 outline-none focus:border-purple-500"
                        />
                        <button
                          type="submit"
                          className="h-7 px-2.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-semibold shrink-0"
                        >
                          Apply
                        </button>
                      </div>
                    </form>

                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <CustomColorCodeButton
                        value={activeColorSlot === 1 ? color : secondaryColor}
                        label={`Color ${activeColorSlot} Picker`}
                        onChange={(hex) => applyColorChoice(hex)}
                        renderTrigger={({ toggle }) => (
                          <button
                            type="button"
                            onClick={toggle}
                            className="flex-1 h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold inline-flex items-center justify-between cursor-pointer"
                          >
                            <span>Modern Color Picker</span>
                            <span
                              className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 shrink-0"
                              style={{ backgroundColor: activeColorSlot === 1 ? color : secondaryColor }}
                            />
                          </button>
                        )}
                      />
                      {bgMeta.canvasBgColor && (
                        <button
                          type="button"
                          onClick={() =>
                            commitWithBg(drawnStrokes, bgMeta.url, bgMeta.opacity, true, '')
                          }
                          className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300"
                        >
                          Reset Bg
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 10. Undo / Redo */}
              <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5">
                <button
                  type="button"
                  disabled={historyPast.length === 0 && drawnStrokes.length === 0}
                  title="Undo (Ctrl+Z)"
                  onClick={handleUndo}
                  className="w-6 h-6 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={historyFuture.length === 0}
                  title="Redo (Ctrl+Y)"
                  onClick={handleRedo}
                  className="w-6 h-6 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}

          {/* Pan & Zoom Controls */}
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5">
            {!effectiveReadOnly && (
              <button
                type="button"
                title="Pan / Hand tool (drag to move around zoomed canvas)"
                onClick={() =>
                  setActiveTool((cur) => (cur === 'pan' ? lastBrushTool : 'pan'))
                }
                className={`w-6 h-6 rounded flex items-center justify-center transition-colors ${
                  activeTool === 'pan'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Hand className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              title="Zoom out"
              onClick={() =>
                setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))
              }
              className="w-6 h-6 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              title="Reset zoom and pan to 100%"
              onClick={resetViewToOriginal}
              className="h-6 px-1.5 rounded text-[10.5px] font-mono tabular-nums text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              title="Zoom in"
              onClick={() =>
                setZoom((z) => Math.min(3.5, Number((z + 0.2).toFixed(2))))
              }
              className="w-6 h-6 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          {/* Export Dropdown & Full Screen Studio Button (No Lock Button) */}
          <div className="inline-flex items-center gap-1">
            <div className="relative" data-studio-dropdown="true">
              <button
                type="button"
                title="Export artwork as High-Res PNG or Vector SVG"
                onClick={() =>
                  setOpenDropdown((cur) => (cur === 'export' ? null : 'export'))
                }
                className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                <span className="hidden sm:inline">Export</span>
                <ChevronDown className="w-2.5 h-2.5 opacity-70" />
              </button>
              {openDropdown === 'export' && (
                <div className={`${STUDIO_DROPDOWN_CLS} sm:right-0 sm:w-48 p-1.5 space-y-1`}>
                  <button
                    type="button"
                    onClick={handleExportPng}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Export High-Res PNG (2x)
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSvg}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Export Vector SVG
                  </button>
                </div>
              )}
            </div>

            {effectiveReadOnly && (
              <button
                type="button"
                onClick={() => {
                  setLocalUnlock(true);
                  onRequestUnlockEdit?.();
                }}
                className="h-7 px-2.5 rounded-lg border border-amber-400 bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 shadow-xs"
              >
                <Unlock className="w-3 h-3" />
                <span>Edit</span>
              </button>
            )}

            <button
              type="button"
              title={
                isFullscreen
                  ? 'Exit Full Screen Studio (Esc)'
                  : 'Open Full Screen Studio'
              }
              onClick={() => {
                if (!isFullscreen) {
                  openFullscreenToEdit();
                  return;
                }
                setSelectedIdx(null);
                setOpenDropdown(null);
                setKritaPopupPalette(null);
                setShowBgModal(false);
                setTextDraftModal(null);
                setRulerMode('off');
                setIsFullscreen(false);
              }}
              className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                isFullscreen
                  ? 'border-purple-500 bg-purple-600 text-white shadow-xs'
                  : 'border-purple-300 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/60'
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="sm:hidden">Done</span>
                  <span className="hidden sm:inline">Done / Exit Full Screen</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Full Screen</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Selected Element Contextual Inspector Bar */}
      {selectedStroke && !effectiveReadOnly && (
        <div className="px-2.5 py-1.5 rounded-lg border border-sky-200 dark:border-sky-900/70 bg-sky-50/80 dark:bg-sky-950/40 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
              Selected {selectedStroke.tool || 'Stroke'} (L{selectedStroke.layerId ?? 2})
            </span>
            {selectedStroke.text && (
              <button
                type="button"
                onClick={() =>
                  setTextDraftModal({
                    pt: selectedStroke.points[0] || { x: 100, y: 100 },
                    text: selectedStroke.text || '',
                    editIdx: selectedIdx,
                  })
                }
                className="h-6 px-2 rounded bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 text-[10.5px] font-semibold text-sky-700 dark:text-sky-300"
              >
                Edit Text
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              title="Flip Horizontal (MS Paint)"
              onClick={() => handleFlipSelected('h')}
              className="h-6 px-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
            >
              <FlipHorizontal className="w-3 h-3" />
              <span>Flip H</span>
            </button>
            <button
              type="button"
              title="Flip Vertical (MS Paint)"
              onClick={() => handleFlipSelected('v')}
              className="h-6 px-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
            >
              <FlipVertical className="w-3 h-3" />
              <span>Flip V</span>
            </button>
            <button
              type="button"
              title="Rotate 90° Clockwise"
              onClick={handleRotateSelected90}
              className="h-6 px-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
            >
              <RotateCw className="w-3 h-3" />
              <span>90°</span>
            </button>
            <button
              type="button"
              onClick={handleDuplicateSelected}
              className="h-6 px-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="h-6 px-2 rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-[10.5px] font-semibold text-rose-600 dark:text-rose-300 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              <span>Delete</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIdx(null)}
              className="h-6 px-1.5 rounded text-[10.5px] text-slate-500 hover:text-slate-700"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Active Ruler / Stencil Controls Bar */}
      {rulerMode !== 'off' && !effectiveReadOnly && (
        <div className="px-2.5 py-1 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex items-center gap-2">
            <RulerVisualIcon kind={rulerMode} />
            <span className="font-semibold text-amber-800 dark:text-amber-200">
              {activeRulerMeta.label} ({rulerAngle}°)
            </span>
            <span className="text-[10px] text-amber-700/80 dark:text-amber-300/70">
              {activeRulerMeta.desc}
            </span>
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            {(rulerMode === 'straight' ||
              rulerMode === 'set_square' ||
              rulerMode === 'parallel_grid') &&
              ([-45, -30, -15, 0, 15, 30, 45, 90] as const).map((ang) => (
                <button
                  key={ang}
                  type="button"
                  onClick={() => setRulerAngle(ang)}
                  className={`h-5 px-1.5 rounded text-[10px] font-semibold tabular-nums ${
                    rulerAngle === ang
                      ? 'bg-amber-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {ang}°
                </button>
              ))}
            {(rulerMode === 'protractor' || rulerMode === 'circle_stencil') && (
              <div className="inline-flex items-center gap-1.5 text-[10px] text-amber-800 dark:text-amber-200">
                <span>Radius</span>
                <input
                  type="range"
                  min={50}
                  max={210}
                  value={rulerRadius}
                  onChange={(e) => setRulerRadius(Number(e.target.value))}
                  className="w-20 accent-amber-600"
                />
              </div>
            )}
            <div className="inline-flex items-center gap-1 text-[10px] text-amber-800 dark:text-amber-200">
              <span>Y</span>
              <input
                type="range"
                min={50}
                max={450}
                value={rulerY}
                onChange={(e) => setRulerY(Number(e.target.value))}
                title="Move ruler vertically"
                className="w-20 accent-amber-600"
              />
            </div>
            <button
              type="button"
              onClick={() => setRulerMode('off')}
              className="h-5 px-1.5 rounded bg-amber-200/70 dark:bg-amber-900/60 text-[10px] font-semibold text-amber-900 dark:text-amber-100"
            >
              Hide
            </button>
          </div>
        </div>
      )}

      {/* Slide / Image Overlay Configuration Bar */}
      {showBgModal && !effectiveReadOnly && (
        <div className="p-2 rounded-lg border border-indigo-200 dark:border-indigo-900/70 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-2 text-xs shrink-0">
          <label className="h-7 px-2.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
            <ImagePlus className="w-3 h-3" />
            <span>Upload Slide / Image</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const dataUrl = await compressImageFileToDataUrl(file);
                  commitWithBg(drawnStrokes, dataUrl, bgMeta.opacity);
                } catch {
                  // ignore
                }
              }}
            />
          </label>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (bgUrlDraft.trim()) {
                commitWithBg(drawnStrokes, bgUrlDraft.trim(), bgMeta.opacity);
              }
            }}
            className="flex-1 min-w-[180px] flex items-center gap-1"
          >
            <input
              type="text"
              value={bgUrlDraft}
              onChange={(e) => setBgUrlDraft(e.target.value)}
              placeholder="Or paste image / diagram URL…"
              className="flex-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px]"
            />
            <button
              type="submit"
              className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Set URL
            </button>
          </form>

          {bgMeta.url && (
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] text-slate-500">Opacity</span>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={bgMeta.opacity}
                onChange={(e) =>
                  commitWithBg(drawnStrokes, bgMeta.url, Number(e.target.value))
                }
                className="w-20 accent-indigo-600"
              />
              <button
                type="button"
                onClick={() => commitWithBg(drawnStrokes, '', 0.85)}
                className="h-6 px-2 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 text-[10.5px] font-semibold inline-flex items-center gap-0.5"
              >
                <X className="w-3 h-3" />
                Remove Image
              </button>
            </div>
          )}
        </div>
      )}

      {/* Text Label Input Bar */}
      {textDraftModal && !effectiveReadOnly && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = textDraftModal.text.trim();
            if (clean) {
              if (
                textDraftModal.editIdx !== null &&
                drawnStrokes[textDraftModal.editIdx]
              ) {
                const next = drawnStrokes.map((st, idx) =>
                  idx === textDraftModal.editIdx
                    ? { ...st, text: clean, color, width: brush }
                    : st
                );
                commitWithBg(next);
              } else {
                const next: SketchStroke[] = [
                  ...drawnStrokes.slice(-(MAX_STROKES - 1)),
                  {
                    tool: 'text',
                    text: clean,
                    color,
                    width: brush,
                    layerId: activeLayerId,
                    points: [textDraftModal.pt],
                  },
                ];
                commitWithBg(next);
              }
            }
            setTextDraftModal(null);
          }}
          className="p-2 rounded-lg border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 flex items-center gap-2 shrink-0"
        >
          <Type className="w-3.5 h-3.5 text-teal-600 shrink-0" />
          <input
            type="text"
            autoFocus
            value={textDraftModal.text}
            onChange={(e) =>
              setTextDraftModal((prev) =>
                prev ? { ...prev, text: e.target.value } : null
              )
            }
            placeholder="Type canvas label text and press Enter…"
            className="flex-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs outline-none"
          />
          <button
            type="submit"
            className="h-7 px-2.5 rounded-md bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
          >
            {textDraftModal.editIdx !== null ? 'Update Label' : 'Add Label'}
          </button>
          <button
            type="button"
            onClick={() => setTextDraftModal(null)}
            className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-500"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Main Full-Bleed Edge-to-Edge Vector & Krita SVG Canvas */}
      <div
        data-no-drawer-swipe="true"
        style={{
          touchAction: effectiveReadOnly ? 'pan-y' : 'none',
          overscrollBehavior: effectiveReadOnly ? 'auto' : 'contain',
          WebkitTouchCallout: 'none',
        }}
        className={`relative ${
          isFullscreen ? 'flex-1 min-h-[200px] flex flex-col' : ''
        } ${effectiveReadOnly ? '' : 'touch-none overscroll-contain'}`}
      >
        {effectiveReadOnly && !isFullscreen && (
          <div className="pointer-events-none absolute bottom-3 inset-x-0 flex justify-center z-20">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                setLocalUnlock(true);
                onRequestUnlockEdit?.();
              }}
              className="pointer-events-auto h-8 px-3.5 rounded-full border border-purple-400/80 bg-white/95 dark:bg-slate-900/95 hover:bg-purple-50 dark:hover:bg-purple-950/60 text-purple-700 dark:text-purple-300 shadow-lg text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Tap to Edit</span>
            </button>
          </div>
        )}
        {!effectiveReadOnly && activeTool === 'eyedropper' && (
          <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-sky-600/95 text-white text-[11px] font-semibold shadow-lg flex items-center gap-2 pointer-events-auto">
            <Pipette className="w-3.5 h-3.5 shrink-0" />
            <span>Color Picker: Tap any stroke or background on canvas to copy color</span>
            <button
              type="button"
              onClick={() => setActiveTool(lastBrushTool)}
              className="px-1.5 py-0.5 rounded bg-white/20 hover:bg-white/30 text-[10px]"
            >
              Cancel
            </button>
          </div>
        )}
        {!effectiveReadOnly && activeTool === 'tape' && (
          <div className="absolute top-2.5 left-2.5 z-20 px-2.5 py-1 rounded-full bg-white/95 dark:bg-slate-900/95 border border-amber-300 dark:border-amber-700 shadow-md flex items-center gap-1.5 pointer-events-auto">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Tape:
            </span>
            {SKETCH_TAPE_COLORS.map((tc) => (
              <button
                key={tc}
                type="button"
                onClick={() => {
                  setActiveColorSlot(1);
                  setColor(tc);
                }}
                className={`w-4 h-4 rounded-full border transition-transform hover:scale-110 ${
                  color === tc
                    ? 'ring-2 ring-amber-500 border-white scale-110'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
                style={{ backgroundColor: tc }}
              />
            ))}
            <CustomColorCodeButton
              size="xs"
              shape="circle"
              value={color}
              label="Custom Study Tape color code"
              onChange={(hex) => {
                setActiveColorSlot(1);
                setColor(hex);
              }}
            />
          </div>
        )}
        <svg
          ref={svgRef}
          viewBox={dynamicViewBox.str}
          preserveAspectRatio="none"
          role="img"
          aria-label="Paint and Krita Art Studio canvas"
          data-no-drawer-swipe="true"
          onWheel={handleWheel}
          onContextMenu={(e: MouseEvent<SVGSVGElement>) => {
            e.preventDefault();
            if (effectiveReadOnly || activePointerIdRef.current !== null || draggingPanRef.current) {
              return;
            }
            const r = e.currentTarget.getBoundingClientRect();
            setKritaPopupPalette({
              x: Math.max(16, Math.min(r.width - 210, e.clientX - r.left)),
              y: Math.max(16, Math.min(r.height - 210, e.clientY - r.top)),
            });
          }}
          style={{
            touchAction: effectiveReadOnly ? 'pan-y' : 'none',
            WebkitUserSelect: 'none',
            WebkitTouchCallout: 'none',
            cursor: buildMsPaintToolCursor(activeTool, color, effectiveReadOnly),
          }}
          className={`w-full ${
            isFullscreen ? 'flex-1 min-h-0 h-full' : inlineHeightClass
          } block rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 select-none ${
            effectiveReadOnly
              ? 'touch-pan-y'
              : activeTool === 'pan'
                ? 'touch-none active:cursor-grabbing'
                : 'touch-none'
          }`}
          onDoubleClick={() => {
            if (effectiveReadOnly) {
              setLocalUnlock(true);
              onRequestUnlockEdit?.();
            }
          }}
          onPointerDown={(e) => {
            if (effectiveReadOnly) return;
            setOpenDropdown(null);
            setKritaPopupPalette(null);
            const pt = pointFrom(e);
            if (pt && e.pointerType !== 'touch') {
              setCursorCoords(pt);
            }

            if (activeTool === 'pan' || (e.pointerType === 'mouse' && e.button === 1)) {
              e.preventDefault();
              e.stopPropagation();
              draggingPanRef.current = {
                pointerId: e.pointerId,
                startClientX: e.clientX,
                startClientY: e.clientY,
                origPan: { ...pan },
              };
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              return;
            }

            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (activePointerIdRef.current !== null) return;
            e.preventDefault();
            e.stopPropagation();

            if (!pt) return;

            // Eyedropper tool: sample color from clicked stroke or canvas background
            if (activeTool === 'eyedropper') {
              const hitIdx = findStrokeAtPoint(pt);
              if (hitIdx !== null && drawnStrokes[hitIdx]) {
                applyColorChoice(drawnStrokes[hitIdx].color);
                flashStatus(`Sampled ${drawnStrokes[hitIdx].color}`);
              } else if (bgMeta.canvasBgColor) {
                applyColorChoice(bgMeta.canvasBgColor);
                flashStatus(`Sampled ${bgMeta.canvasBgColor}`);
              }
              setActiveTool(lastBrushTool);
              return;
            }

            // MS Paint Flood Fill Bucket: fill clicked closed shape or fill canvas background
            if (activeTool === 'bucket') {
              const hitIdx = findStrokeAtPoint(pt);
              const fillHex = activeColorSlot === 2 ? secondaryColor : color;
              if (hitIdx !== null && drawnStrokes[hitIdx]) {
                const next = drawnStrokes.map((st, idx) =>
                  idx === hitIdx
                    ? {
                        ...st,
                        filled: true,
                        solidFill: true,
                        fillColor: fillHex,
                      }
                    : st
                );
                commitWithBg(next);
                flashStatus('Filled shape with Paint Bucket');
              } else {
                commitWithBg(drawnStrokes, bgMeta.url, bgMeta.opacity, true, fillHex);
                flashStatus('Filled canvas background');
              }
              return;
            }

            if (activeTool === 'text') {
              const hitIdx = findStrokeAtPoint(pt);
              if (
                hitIdx !== null &&
                (drawnStrokes[hitIdx].tool === 'text' || drawnStrokes[hitIdx].text)
              ) {
                setTextDraftModal({
                  pt: drawnStrokes[hitIdx].points[0] || pt,
                  text: drawnStrokes[hitIdx].text || '',
                  editIdx: hitIdx,
                });
              } else {
                setTextDraftModal({ pt, text: '', editIdx: null });
              }
              return;
            }

            if (activeTool === 'select') {
              const hitIdx = findStrokeAtPoint(pt);
              setSelectedIdx(hitIdx);
              if (hitIdx !== null && drawnStrokes[hitIdx]) {
                draggingSelectionRef.current = {
                  idx: hitIdx,
                  startPt: pt,
                  origPoints: drawnStrokes[hitIdx].points.map((p) => ({ ...p })),
                };
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }
              return;
            }

            if (activeTool === 'eraser' || activeTool === 'pixel_eraser') {
              activePointerIdRef.current = e.pointerId;
              erasingDraftRef.current = { strokes: drawnStrokes, mutated: false };
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              eraseStrokeNearPoint(pt, activeTool === 'pixel_eraser');
              return;
            }

            activePointerIdRef.current = e.pointerId;
            if (GEOMETRIC_TOOLS.has(activeTool as SketchToolKind)) {
              shapeStartPtRef.current = pt;
              activePointsRef.current = [pt, pt];
            } else {
              shapeStartPtRef.current = null;
              activePointsRef.current = [pt];
            }
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            updateLivePathDom(activePointsRef.current);
          }}
          onPointerMove={(e) => {
            if (effectiveReadOnly) return;
            const pt = pointFrom(e);
            if (pt && e.pointerType !== 'touch' && activePointerIdRef.current === null) {
              setCursorCoords(pt);
            }

            if (
              draggingPanRef.current &&
              draggingPanRef.current.pointerId === e.pointerId
            ) {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              if (!rect || rect.width <= 0 || rect.height <= 0) return;
              const dx =
                ((e.clientX - draggingPanRef.current.startClientX) / rect.width) *
                dynamicViewBox.vw;
              const dy =
                ((e.clientY - draggingPanRef.current.startClientY) / rect.height) *
                dynamicViewBox.vh;
              setPan({
                x: Math.round(draggingPanRef.current.origPan.x + dx),
                y: Math.round(draggingPanRef.current.origPan.y + dy),
              });
              return;
            }

            if (draggingSelectionRef.current && pt) {
              e.preventDefault();
              const { idx, startPt, origPoints } = draggingSelectionRef.current;
              const dx = pt.x - startPt.x;
              const dy = pt.y - startPt.y;
              if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                const movedPts = origPoints.map((p) => ({
                  x: Math.round(p.x + dx),
                  y: Math.round(p.y + dy),
                }));
                const next = drawnStrokes.map((st, i) =>
                  i === idx ? { ...st, points: movedPts } : st
                );
                commitWithBg(next, bgMeta.url, bgMeta.opacity, false);
              }
              return;
            }

            if (activePointerIdRef.current !== e.pointerId) return;
            e.preventDefault();
            e.stopPropagation();

            if (!pt) return;

            if (activeTool === 'eraser' || activeTool === 'pixel_eraser') {
              eraseStrokeNearPoint(pt, activeTool === 'pixel_eraser');
              return;
            }

            if (
              shapeStartPtRef.current &&
              GEOMETRIC_TOOLS.has(activeTool as SketchToolKind)
            ) {
              const shapePts = buildGeometricShapePoints(
                activeTool as SketchToolKind,
                shapeStartPtRef.current,
                pt,
                e.shiftKey
              );
              activePointsRef.current = shapePts;
              updateLivePathDom(shapePts);
              return;
            }

            const pts = activePointsRef.current;
            if (pts.length >= MAX_POINTS_PER_STROKE) return;

            const last = pts[pts.length - 1];
            if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < MIN_POINT_DIST) {
              return;
            }
            pts.push(pt);
            updateLivePathDom(pts);
          }}
          onPointerUp={(e) => {
            if (
              draggingPanRef.current &&
              draggingPanRef.current.pointerId === e.pointerId
            ) {
              draggingPanRef.current = null;
              return;
            }
            if (draggingSelectionRef.current) {
              draggingSelectionRef.current = null;
              return;
            }
            if (activePointerIdRef.current !== e.pointerId) return;
            e.preventDefault();
            e.stopPropagation();
            finishStroke(e, true);
          }}
          onPointerCancel={(e) => {
            finishStroke(e, false);
          }}
          onPointerLeave={() => {
            setCursorCoords(null);
          }}
          onLostPointerCapture={() => {
            if (activePointerIdRef.current !== null) {
              finishStroke(undefined, true);
            }
          }}
        >
          <defs>
            <pattern
              id="jl-sketch-grid"
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="rgba(148, 163, 184, 0.24)"
                strokeWidth="1"
              />
            </pattern>
            <pattern
              id="jl-sketch-dots"
              width="32"
              height="32"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="16" cy="16" r="1.6" fill="rgba(148, 163, 184, 0.44)" />
            </pattern>
            <pattern
              id="jl-sketch-ruled"
              width="100"
              height="38"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="37"
                x2="100"
                y2="37"
                stroke="rgba(148, 163, 184, 0.3)"
                strokeWidth="1.2"
              />
            </pattern>
            <pattern
              id="jl-sketch-isometric"
              width="56"
              height="32"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 0 0 L 56 32 M 56 0 L 0 32 M 0 16 L 56 16"
                fill="none"
                stroke="rgba(148, 163, 184, 0.22)"
                strokeWidth="0.9"
              />
            </pattern>
            <filter id="jl-krita-airbrush" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="2.6" />
            </filter>
          </defs>

          {/* Optional Flood-Filled Canvas Background Color */}
          {bgMeta.canvasBgColor && (
            <rect
              x={dynamicViewBox.vx - 1000}
              y={dynamicViewBox.vy - 1000}
              width={dynamicViewBox.vw + 2000}
              height={dynamicViewBox.vh + 2000}
              fill={bgMeta.canvasBgColor}
              pointerEvents="none"
            />
          )}

          {bgMeta.url && (
            <image
              href={bgMeta.url}
              x="0"
              y="0"
              width={1000}
              height={500}
              preserveAspectRatio="xMidYMid meet"
              opacity={bgMeta.opacity}
              pointerEvents="none"
            />
          )}

          {/* Full-bleed paper grid across the entire dynamic viewBox */}
          {(paperKind === 'grid' ||
            paperKind === 'dots' ||
            paperKind === 'ruled' ||
            paperKind === 'isometric') && (
            <rect
              x={dynamicViewBox.vx - 1000}
              y={dynamicViewBox.vy - 1000}
              width={dynamicViewBox.vw + 2000}
              height={dynamicViewBox.vh + 2000}
              fill={`url(#jl-sketch-${paperKind})`}
              pointerEvents="none"
            />
          )}

          {paperKind === 'cornell' && (
            <g pointerEvents="none">
              <rect
                x={dynamicViewBox.vx - 1000}
                y={dynamicViewBox.vy - 1000}
                width={dynamicViewBox.vw + 2000}
                height={dynamicViewBox.vh + 2000}
                fill="url(#jl-sketch-ruled)"
              />
              <line
                x1={dynamicViewBox.vx + Math.round(dynamicViewBox.vw * 0.24)}
                y1={dynamicViewBox.vy}
                x2={dynamicViewBox.vx + Math.round(dynamicViewBox.vw * 0.24)}
                y2={dynamicViewBox.vy + Math.round(dynamicViewBox.vh * 0.82)}
                stroke="rgba(244, 63, 94, 0.38)"
                strokeWidth="1.8"
              />
              <line
                x1={dynamicViewBox.vx}
                y1={dynamicViewBox.vy + Math.round(dynamicViewBox.vh * 0.82)}
                x2={dynamicViewBox.vx + dynamicViewBox.vw}
                y2={dynamicViewBox.vy + Math.round(dynamicViewBox.vh * 0.82)}
                stroke="rgba(148, 163, 184, 0.45)"
                strokeWidth="1.8"
              />
            </g>
          )}

          {paperKind === 'perspective' && (
            <g pointerEvents="none" stroke="rgba(14, 165, 233, 0.25)" strokeWidth="1">
              <line
                x1={dynamicViewBox.vx}
                y1={BASE_CENTER_Y}
                x2={dynamicViewBox.vx + dynamicViewBox.vw}
                y2={BASE_CENTER_Y}
                stroke="rgba(14, 165, 233, 0.5)"
                strokeWidth="1.4"
              />
              {[-240, -140, -60, 60, 140, 240].map((offsetY, i) => (
                <React.Fragment key={i}>
                  <line
                    x1={dynamicViewBox.vx + 40}
                    y1={BASE_CENTER_Y}
                    x2={dynamicViewBox.vx + dynamicViewBox.vw}
                    y2={BASE_CENTER_Y + offsetY * 2}
                  />
                  <line
                    x1={dynamicViewBox.vx + dynamicViewBox.vw - 40}
                    y1={BASE_CENTER_Y}
                    x2={dynamicViewBox.vx}
                    y2={BASE_CENTER_Y + offsetY * 2}
                  />
                </React.Fragment>
              ))}
            </g>
          )}

          {paperKind === 'thirds' && (
            <g
              pointerEvents="none"
              stroke="rgba(148, 163, 184, 0.42)"
              strokeWidth="1.2"
              strokeDasharray="6 4"
            >
              <line
                x1={dynamicViewBox.vx + dynamicViewBox.vw / 3}
                y1={dynamicViewBox.vy}
                x2={dynamicViewBox.vx + dynamicViewBox.vw / 3}
                y2={dynamicViewBox.vy + dynamicViewBox.vh}
              />
              <line
                x1={dynamicViewBox.vx + (dynamicViewBox.vw * 2) / 3}
                y1={dynamicViewBox.vy}
                x2={dynamicViewBox.vx + (dynamicViewBox.vw * 2) / 3}
                y2={dynamicViewBox.vy + dynamicViewBox.vh}
              />
              <line
                x1={dynamicViewBox.vx}
                y1={dynamicViewBox.vy + dynamicViewBox.vh / 3}
                x2={dynamicViewBox.vx + dynamicViewBox.vw}
                y2={dynamicViewBox.vy + dynamicViewBox.vh / 3}
              />
              <line
                x1={dynamicViewBox.vx}
                y1={dynamicViewBox.vy + (dynamicViewBox.vh * 2) / 3}
                x2={dynamicViewBox.vx + dynamicViewBox.vw}
                y2={dynamicViewBox.vy + (dynamicViewBox.vh * 2) / 3}
              />
            </g>
          )}

          {/* Krita Symmetry Axis Guides (when symmetry mode is active) */}
          {symmetryMode !== 'off' && !effectiveReadOnly && (
            <g
              pointerEvents="none"
              stroke="rgba(219, 39, 119, 0.45)"
              strokeWidth="1.2"
              strokeDasharray="6 4"
            >
              {(symmetryMode === 'horizontal' ||
                symmetryMode === 'quad' ||
                symmetryMode === 'mandala6' ||
                symmetryMode === 'mandala8' ||
                symmetryMode === 'mandala12') && (
                <line
                  x1={BASE_CENTER_X}
                  y1={dynamicViewBox.vy}
                  x2={BASE_CENTER_X}
                  y2={dynamicViewBox.vy + dynamicViewBox.vh}
                />
              )}
              {(symmetryMode === 'vertical' ||
                symmetryMode === 'quad' ||
                symmetryMode === 'mandala6' ||
                symmetryMode === 'mandala8' ||
                symmetryMode === 'mandala12') && (
                <line
                  x1={dynamicViewBox.vx}
                  y1={BASE_CENTER_Y}
                  x2={dynamicViewBox.vx + dynamicViewBox.vw}
                  y2={BASE_CENTER_Y}
                />
              )}
              {(symmetryMode === 'mandala6' ||
                symmetryMode === 'mandala8' ||
                symmetryMode === 'mandala12') && (
                <circle
                  cx={BASE_CENTER_X}
                  cy={BASE_CENTER_Y}
                  r={10}
                  fill="none"
                  stroke="rgba(219, 39, 119, 0.6)"
                />
              )}
            </g>
          )}

          {/* Drawn Strokes, Shapes & Text Labels (rendered in Layer order 1..4) */}
          {[1, 2, 3, 4].map((layerNum) => {
            if (hiddenLayers[layerNum]) return null;
            return (
              <g key={`layer-${layerNum}`}>
                {renderedStrokes.map((stroke, idx) => {
                  const sLayer = stroke.layerId ?? 2;
                  if (sLayer !== layerNum) return null;

                  const isTape = stroke.tool === 'tape';
                  const isHighlighter = stroke.tool === 'highlighter';
                  const isWatercolor = stroke.tool === 'watercolor';
                  const isSmudge = stroke.tool === 'smudge_blend';
                  const isOil = stroke.tool === 'oil_paint';
                  const isPixel = stroke.tool === 'pixel_brush';
                  const isAirbrush = stroke.tool === 'airbrush';
                  const isCalligraphy =
                    stroke.tool === 'calligraphy' ||
                    isWatercolor ||
                    isAirbrush ||
                    isSmudge ||
                    isOil;
                  const isTapeRevealed = isTape && Boolean(revealedTapeSet[idx]);
                  const isText = stroke.tool === 'text' || Boolean(stroke.text);

                  if (isText) {
                    const pt = stroke.points[0] || { x: 100, y: 100 };
                    const fontSize = Math.max(15, stroke.width * 5);
                    return (
                      <text
                        key={idx}
                        x={pt.x}
                        y={pt.y}
                        fill={stroke.color}
                        fillOpacity={stroke.opacity ?? 1}
                        fontSize={fontSize}
                        fontWeight={600}
                        fontFamily="system-ui, -apple-system, sans-serif"
                        style={{
                          cursor: activeTool === 'select' ? 'move' : 'pointer',
                          mixBlendMode: stroke.blendMode || 'normal',
                        }}
                        onDoubleClick={(ev) => {
                          if (effectiveReadOnly) return;
                          ev.stopPropagation();
                          setTextDraftModal({
                            pt,
                            text: stroke.text || '',
                            editIdx: idx,
                          });
                        }}
                      >
                        {stroke.text}
                      </text>
                    );
                  }

                  const da = isTapeRevealed
                    ? '8 6'
                    : dashArrayFor(stroke.dash, stroke.width, stroke.tool);
                  const hasFill =
                    Boolean(stroke.filled) &&
                    Boolean(stroke.tool && CLOSED_SHAPE_TOOLS.has(stroke.tool));
                  const baseOp = stroke.opacity ?? 1;
                  const computedStrokeOpacity = isHighlighter
                    ? 0.36 * baseOp
                    : isWatercolor
                      ? 0.42 * baseOp
                      : isSmudge
                        ? 0.58 * baseOp
                        : isAirbrush
                          ? 0.62 * baseOp
                          : isTape
                            ? isTapeRevealed
                              ? 0.16
                              : 0.96
                            : baseOp;

                  return (
                    <path
                      key={idx}
                      d={buildSvgPath(stroke.points, isCalligraphy)}
                      fill={hasFill ? stroke.fillColor || stroke.color : 'none'}
                      fillOpacity={
                        hasFill ? (stroke.solidFill ? 0.88 : 0.22) : undefined
                      }
                      stroke={stroke.color}
                      strokeWidth={stroke.width}
                      strokeOpacity={computedStrokeOpacity}
                      strokeDasharray={da}
                      strokeLinecap={isHighlighter || isPixel ? 'square' : 'round'}
                      strokeLinejoin={isPixel ? 'miter' : 'round'}
                      filter={isAirbrush ? 'url(#jl-krita-airbrush)' : undefined}
                      style={{
                        ...(isTape
                          ? { cursor: 'pointer' }
                          : activeTool === 'select' && !effectiveReadOnly
                            ? { cursor: 'move' }
                            : {}),
                        ...(stroke.blendMode && stroke.blendMode !== 'normal'
                          ? { mixBlendMode: stroke.blendMode }
                          : {}),
                      }}
                      onPointerDown={
                        isTape
                          ? (ev) => {
                              if (
                                (activeTool === 'eraser' ||
                                  activeTool === 'pixel_eraser' ||
                                  activeTool === 'eyedropper' ||
                                  activeTool === 'bucket' ||
                                  activeTool === 'select') &&
                                !effectiveReadOnly
                              ) {
                                return;
                              }
                              ev.stopPropagation();
                              setRevealedTapeSet((prev) => ({
                                ...prev,
                                [idx]: !prev[idx],
                              }));
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </g>
            );
          })}

          {/* Selected Element Bounding Box */}
          {selectedBounds && !effectiveReadOnly && (
            <rect
              x={selectedBounds.minX}
              y={selectedBounds.minY}
              width={Math.max(8, selectedBounds.maxX - selectedBounds.minX)}
              height={Math.max(8, selectedBounds.maxY - selectedBounds.minY)}
              fill="rgba(14, 165, 233, 0.06)"
              stroke="#0284c7"
              strokeWidth="1.5"
              strokeDasharray="6 4"
              rx="4"
              pointerEvents="none"
            />
          )}

          {/* Multi-Ruler & Stencil Visual Overlays */}
          {rulerMode === 'straight' && !effectiveReadOnly && (
            <g
              transform={`translate(${BASE_CENTER_X}, ${rulerY}) rotate(${rulerAngle})`}
              pointerEvents="none"
            >
              <rect
                x={-460}
                y={-18}
                width={920}
                height={36}
                rx={6}
                fill="rgba(254, 243, 199, 0.78)"
                stroke="rgba(217, 119, 6, 0.8)"
                strokeWidth="1.5"
              />
              {Array.from({ length: 37 }, (_, i) => {
                const tickX = -450 + i * 25;
                const major = i % 2 === 0;
                return (
                  <line
                    key={i}
                    x1={tickX}
                    y1={-18}
                    x2={tickX}
                    y2={major ? -6 : -11}
                    stroke="rgba(180, 83, 9, 0.78)"
                    strokeWidth={major ? 1.4 : 0.9}
                  />
                );
              })}
              <text
                x={0}
                y={6}
                textAnchor="middle"
                fill="rgba(146, 64, 14, 0.92)"
                fontSize="12"
                fontWeight="700"
                fontFamily="monospace"
              >
                STRAIGHT-EDGE RULER · {rulerAngle}°
              </text>
            </g>
          )}

          {rulerMode === 'protractor' && !effectiveReadOnly && (
            <g
              transform={`translate(${BASE_CENTER_X}, ${rulerY})`}
              pointerEvents="none"
            >
              <path
                d={`M ${-rulerRadius} 0 A ${rulerRadius} ${rulerRadius} 0 0 1 ${rulerRadius} 0 Z`}
                fill="rgba(254, 243, 199, 0.55)"
                stroke="rgba(217, 119, 6, 0.85)"
                strokeWidth="1.6"
              />
              {Array.from({ length: 13 }, (_, i) => {
                const deg = i * 15;
                const rad = (-deg * Math.PI) / 180;
                const x1 = Math.cos(rad) * (rulerRadius - 14);
                const y1 = Math.sin(rad) * (rulerRadius - 14);
                const x2 = Math.cos(rad) * rulerRadius;
                const y2 = Math.sin(rad) * rulerRadius;
                return (
                  <line
                    key={i}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="rgba(180, 83, 9, 0.75)"
                    strokeWidth="1.2"
                  />
                );
              })}
              <text
                x={0}
                y={-12}
                textAnchor="middle"
                fill="rgba(146, 64, 14, 0.92)"
                fontSize="11"
                fontWeight="700"
                fontFamily="monospace"
              >
                180° PROTRACTOR (15° SNAP)
              </text>
            </g>
          )}

          {rulerMode === 'set_square' && !effectiveReadOnly && (
            <g
              transform={`translate(${BASE_CENTER_X}, ${rulerY}) rotate(${rulerAngle})`}
              pointerEvents="none"
            >
              <polygon
                points="-90,-110 90,70 -90,70"
                fill="rgba(254, 243, 199, 0.62)"
                stroke="rgba(217, 119, 6, 0.85)"
                strokeWidth="1.6"
              />
              <polygon
                points="-65,-35 20,50 -65,50"
                fill="rgba(255, 255, 255, 0.55)"
                stroke="rgba(217, 119, 6, 0.6)"
                strokeWidth="1.2"
              />
              <text
                x={-35}
                y={64}
                textAnchor="middle"
                fill="rgba(146, 64, 14, 0.92)"
                fontSize="10"
                fontWeight="700"
                fontFamily="monospace"
              >
                45°/90° SET SQUARE
              </text>
            </g>
          )}

          {rulerMode === 'circle_stencil' && !effectiveReadOnly && (
            <g
              transform={`translate(${BASE_CENTER_X}, ${rulerY})`}
              pointerEvents="none"
            >
              {[1, 0.66, 0.33].map((scale, i) => (
                <circle
                  key={i}
                  cx={0}
                  cy={0}
                  r={Math.round(rulerRadius * scale)}
                  fill="none"
                  stroke="rgba(217, 119, 6, 0.72)"
                  strokeWidth={i === 0 ? '1.6' : '1.1'}
                  strokeDasharray={i === 0 ? undefined : '5 3'}
                />
              ))}
              <line x1={-12} y1={0} x2={12} y2={0} stroke="rgba(217, 119, 6, 0.8)" />
              <line x1={0} y1={-12} x2={0} y2={12} stroke="rgba(217, 119, 6, 0.8)" />
            </g>
          )}

          {rulerMode === 'parallel_grid' && !effectiveReadOnly && (
            <g
              transform={`translate(${BASE_CENTER_X}, ${rulerY}) rotate(${rulerAngle})`}
              pointerEvents="none"
              stroke="rgba(217, 119, 6, 0.45)"
              strokeWidth="1.1"
              strokeDasharray="6 4"
            >
              {[-96, -72, -48, -24, 0, 24, 48, 72, 96].map((offY) => (
                <line key={offY} x1={-480} y1={offY} x2={480} y2={offY} />
              ))}
            </g>
          )}

          {/* Ephemeral Glowing Laser Pointer Trails */}
          {laserTrails.map((trail) => (
            <g key={trail.id} pointerEvents="none">
              <path
                d={buildSvgPath(trail.points, true)}
                fill="none"
                stroke="rgba(239, 68, 68, 0.28)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={buildSvgPath(trail.points, true)}
                fill="none"
                stroke="#ef4444"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          ))}

          {/* Live In-Progress Stroke Group (supports multi-ray Krita symmetry in real time) */}
          <g ref={liveGroupRef} pointerEvents="none" />

          {/* Live Microsoft Paint & Krita Tool Nib / Brush Size / Eraser Box Footprint at Cursor */}
          {cursorCoords && !effectiveReadOnly && (
            <g pointerEvents="none">
              {(activeTool === 'pen' ||
                activeTool === 'charcoal' ||
                activeTool === 'stipple' ||
                activeTool === 'airbrush' ||
                activeTool === 'watercolor' ||
                activeTool === 'oil_paint' ||
                activeTool === 'smudge_blend' ||
                activeTool === 'ink_splatter' ||
                activeTool === 'pixel_brush') && (
                <>
                  <circle
                    cx={cursorCoords.x}
                    cy={cursorCoords.y}
                    r={Math.max(
                      2,
                      effectiveStrokeWidth(activeTool as SketchToolKind, brush) / 2
                    )}
                    fill={color}
                    fillOpacity={
                      activeTool === 'airbrush' || activeTool === 'watercolor'
                        ? 0.16
                        : 0.22
                    }
                    stroke={color}
                    strokeWidth="1.1"
                  />
                  <circle
                    cx={cursorCoords.x}
                    cy={cursorCoords.y}
                    r={1.1}
                    fill={color}
                  />
                </>
              )}
              {activeTool === 'calligraphy' && (
                <line
                  x1={cursorCoords.x - Math.max(4, brush * 0.7)}
                  y1={cursorCoords.y + Math.max(4, brush * 0.7)}
                  x2={cursorCoords.x + Math.max(4, brush * 0.7)}
                  y2={cursorCoords.y - Math.max(4, brush * 0.7)}
                  stroke={color}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              )}
              {activeTool === 'highlighter' && (
                <rect
                  x={cursorCoords.x - 4}
                  y={cursorCoords.y - effectiveStrokeWidth('highlighter', brush) / 2}
                  width={8}
                  height={effectiveStrokeWidth('highlighter', brush)}
                  rx={2}
                  fill={color}
                  fillOpacity={0.38}
                  stroke={color}
                  strokeWidth="1.2"
                />
              )}
              {activeTool === 'tape' && (
                <rect
                  x={cursorCoords.x - 8}
                  y={cursorCoords.y - effectiveStrokeWidth('tape', brush) / 2}
                  width={16}
                  height={effectiveStrokeWidth('tape', brush)}
                  rx={4}
                  fill="#9333ea"
                  fillOpacity={0.28}
                  stroke="#9333ea"
                  strokeWidth="1.4"
                  strokeDasharray="3 2"
                />
              )}
              {(activeTool === 'eraser' || activeTool === 'pixel_eraser') && (
                <rect
                  x={
                    cursorCoords.x -
                    (activeTool === 'pixel_eraser' ? Math.max(10, brush * 1.6) : 18)
                  }
                  y={
                    cursorCoords.y -
                    (activeTool === 'pixel_eraser' ? Math.max(10, brush * 1.6) : 18)
                  }
                  width={
                    activeTool === 'pixel_eraser' ? Math.max(20, brush * 3.2) : 36
                  }
                  height={
                    activeTool === 'pixel_eraser' ? Math.max(20, brush * 3.2) : 36
                  }
                  rx={2}
                  fill={
                    activeTool === 'pixel_eraser'
                      ? 'rgba(255, 228, 230, 0.78)'
                      : 'rgba(255, 255, 255, 0.85)'
                  }
                  stroke="#0f172a"
                  strokeWidth="1.5"
                />
              )}
              {activeTool === 'laser' && (
                <>
                  <circle
                    cx={cursorCoords.x}
                    cy={cursorCoords.y}
                    r={9}
                    fill="rgba(239, 68, 68, 0.25)"
                  />
                  <circle
                    cx={cursorCoords.x}
                    cy={cursorCoords.y}
                    r={3.5}
                    fill="#ef4444"
                    stroke="#ffffff"
                    strokeWidth="1.2"
                  />
                </>
              )}
            </g>
          )}
        </svg>

        {/* Krita Right-Click Pop-up Palette on Canvas */}
        {kritaPopupPalette && !effectiveReadOnly && (
          <div
            data-studio-dropdown="true"
            style={{ left: kritaPopupPalette.x, top: kritaPopupPalette.y }}
            className="absolute z-50 w-60 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400">
              <span>Krita Pop-up Palette</span>
              <button
                type="button"
                onClick={() => setKritaPopupPalette(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {MS_PAINT_PALETTE.slice(0, 11).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    applyColorChoice(c);
                    setKritaPopupPalette(null);
                  }}
                  className="w-6 h-6 rounded-full border border-slate-300 dark:border-slate-600"
                  style={{ backgroundColor: c }}
                />
              ))}
              <CustomColorCodeButton
                size="sm"
                shape="circle"
                value={activeColorSlot === 1 ? color : secondaryColor}
                label="Custom color code"
                onChange={(hex) => {
                  applyColorChoice(hex);
                  setKritaPopupPalette(null);
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-1 pt-1 border-t border-slate-100 dark:border-slate-800">
              {BRUSH_PRESETS.slice(0, 8).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setLastBrushTool(b.id);
                    setActiveTool(b.id);
                    setKritaPopupPalette(null);
                  }}
                  className={`px-2 py-1 rounded text-[10.5px] font-semibold inline-flex items-center gap-1.5 text-left truncate ${
                    activeTool === b.id
                      ? 'bg-purple-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <BrushVisualPreview tool={b.id} />
                  <span className="truncate">{b.shortLabel}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Status Bar */}
      <div className="pt-0.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500 dark:text-slate-400 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          {!effectiveReadOnly ? (
            <>
              <span className="font-semibold text-slate-700 dark:text-slate-300 capitalize">
                Tool: {activeTool.replace('_', ' ')}
              </span>
              <span className="font-mono text-slate-400">
                · Layer {activeLayerId} · {dynamicViewBox.fullW} × {dynamicViewBox.fullH}px
              </span>
              {cursorCoords && (
                <span className="font-mono tabular-nums text-slate-500">
                  · X: {cursorCoords.x}, Y: {cursorCoords.y}
                </span>
              )}
              <span className="hidden md:inline text-slate-400">
                · Right-click canvas for Krita Quick Palette
              </span>
            </>
          ) : (
            <span className="text-slate-400">
              Read-only · Tap <strong className="text-purple-600 dark:text-purple-400">Edit</strong> to draw inline
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 ml-auto">
          {!isFullscreen && (
            <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5">
              {(['compact', 'original', 'tall'] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setInlineHeight(h)}
                  className={`h-5 px-1.5 rounded text-[10px] font-semibold capitalize transition-colors ${
                    inlineHeight === h
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (isFullscreen) {
    const fullscreenOverlay = (
      <>
        <div
          data-no-drawer-swipe="true"
          className="fixed inset-0 z-[115] bg-slate-950/65"
        />
        {sketchpadShell}
      </>
    );

    return (
      <>
        {typeof document !== 'undefined'
          ? createPortal(fullscreenOverlay, document.body)
          : fullscreenOverlay}
        <div className="my-1.5 h-24 rounded-xl border border-dashed border-purple-300 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20 flex items-center justify-center gap-2 text-xs text-purple-700 dark:text-purple-300">
          <span>Paint & Krita Art Studio active in full screen…</span>
          <button
            type="button"
            onClick={() => setIsFullscreen(false)}
            className="px-2.5 py-1 rounded-md bg-purple-600 text-white font-semibold text-[11px]"
          >
            Return to Inline View
          </button>
        </div>
      </>
    );
  }

  return sketchpadShell;
}
