import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  LineChart,
  Lock,
  Maximize2,
  Minimize2,
  Pencil,
  PieChart,
  Plus,
  Radar,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { CustomColorCodeButton } from '../ui/CustomColorCodeButton';
import { CanvasPreviewLock } from './CanvasPreviewLock';
import { InlineFloatingControls, InlineFloatingTitle } from './InlineBlockChrome';

const DEFAULT_CHART_TITLES = new Set(['', 'Quarterly Performance Breakdown']);

function isDefaultChartTitle(title: string | undefined): boolean {
  return DEFAULT_CHART_TITLES.has((title || '').trim());
}

export type ChartKind = 'bar' | 'line' | 'pie' | 'donut' | 'area' | 'radar';

export type BarVariant =
  | 'vertical'
  | 'horizontal'
  | 'capsule'
  | 'lollipop'
  | 'waterfall'
  | 'ranked'
  | 'cone_peak'
  | 'diverging';

export type PieVariant =
  | 'classic'
  | 'exploded'
  | 'rose'
  | 'semi_pie'
  | 'nested_pie'
  | 'spoke_wheel'
  | 'spiral_pie'
  | 'sunburst';

export type DonutVariant =
  | 'ring'
  | 'gauge'
  | 'concentric'
  | 'segmented'
  | 'variable_ring'
  | 'thin_halo'
  | 'meter_arc'
  | 'double_donut';

export type LineVariant =
  | 'smooth'
  | 'straight'
  | 'callouts'
  | 'dropline'
  | 'dashed_avg'
  | 'envelope'
  | 'glow_dots'
  | 'multi_grid';

export type AreaVariant =
  | 'smooth_area'
  | 'sharp_area'
  | 'target_area'
  | 'stream'
  | 'layered_wave'
  | 'striped_area'
  | 'ridge_waves'
  | 'baseline_glow';

export type RadarVariant =
  | 'spider'
  | 'bullseye'
  | 'petals'
  | 'spokes'
  | 'target_zone'
  | 'contour'
  | 'compass'
  | 'dual_radar';

export type ChartVariant =
  | BarVariant
  | PieVariant
  | DonutVariant
  | LineVariant
  | AreaVariant
  | RadarVariant;

export interface ChartVariantOption {
  id: ChartVariant;
  label: string;
  hint: string;
}

export const CHART_VARIANTS_BY_KIND: Record<ChartKind, ChartVariantOption[]> = {
  pie: [
    { id: 'classic', label: 'Classic Pie', hint: 'Full circular sectors' },
    { id: 'exploded', label: 'Exploded', hint: 'Separated floating slices' },
    { id: 'rose', label: 'Nightingale Rose', hint: 'Radius scales by value' },
    { id: 'semi_pie', label: 'Half-Pie Fan', hint: '180° upper hemisphere' },
    { id: 'nested_pie', label: 'Dual-Core Pie', hint: 'Inner highlight core' },
    { id: 'spoke_wheel', label: 'Radial Wheel', hint: 'Callout spokes & pins' },
    { id: 'spiral_pie', label: 'Spiral Sector', hint: 'Progressive radius steps' },
    { id: 'sunburst', label: 'Sunburst Halo', hint: 'Outer proportional ring' },
  ],
  donut: [
    { id: 'ring', label: 'Classic Ring', hint: 'Smooth ring + total' },
    { id: 'gauge', label: 'Half Gauge', hint: '180° speedometer arc' },
    { id: 'concentric', label: 'Orbit Rings', hint: 'Nested radial tracks' },
    { id: 'segmented', label: 'Gapped Arcs', hint: 'Padded ring blocks' },
    { id: 'variable_ring', label: 'Stepped Depth', hint: 'Thickness scales by value' },
    { id: 'thin_halo', label: 'Minimal Halo', hint: 'Precision slim ring' },
    { id: 'meter_arc', label: '270° Dial', hint: 'Open dashboard meter' },
    { id: 'double_donut', label: 'Dual Ring', hint: 'Inner & outer comparison' },
  ],
  bar: [
    { id: 'vertical', label: 'Columns', hint: 'Classic vertical bars' },
    { id: 'horizontal', label: 'Progress Bars', hint: 'Horizontal track bars' },
    { id: 'capsule', label: 'Track Capsules', hint: 'Filled pill inside track' },
    { id: 'lollipop', label: 'Lollipop Pins', hint: 'Stems with circle heads' },
    { id: 'waterfall', label: 'Waterfall Steps', hint: 'Cumulative step rise' },
    { id: 'ranked', label: 'Ranked Split', hint: 'Leaderboard badge bars' },
    { id: 'cone_peak', label: 'Tapered Peaks', hint: 'Sleek spire columns' },
    { id: 'diverging', label: 'Delta Variance', hint: 'Above/below mean split' },
  ],
  line: [
    { id: 'smooth', label: 'Smooth Curve', hint: 'Cubic bezier spline' },
    { id: 'straight', label: 'Sharp Polyline', hint: 'Direct point segments' },
    { id: 'callouts', label: 'Peak Badges', hint: 'Floating value callout pills' },
    { id: 'dropline', label: 'Stem Drop-Line', hint: 'Vertical baseline stems' },
    { id: 'dashed_avg', label: 'Trend + Mean', hint: 'With average benchmark' },
    { id: 'envelope', label: 'Range Ribbon', hint: 'Confidence band halo' },
    { id: 'glow_dots', label: 'Halo Nodes', hint: 'Double-ring beacon points' },
    { id: 'multi_grid', label: 'Dot Matrix', hint: 'Precision coordinate mesh' },
  ],
  area: [
    { id: 'smooth_area', label: 'Smooth Gradient', hint: 'Curved gradient fill' },
    { id: 'sharp_area', label: 'Polygon Peak', hint: 'Angular mountain fill' },
    { id: 'target_area', label: 'Threshold Fill', hint: 'Area + goal benchmark line' },
    { id: 'stream', label: 'Mirrored Stream', hint: 'Symmetric center wave' },
    { id: 'layered_wave', label: 'Harmonic Depth', hint: 'Dual-depth echo wave' },
    { id: 'striped_area', label: 'Color Zones', hint: 'Segmented color bands' },
    { id: 'ridge_waves', label: 'Horizon Ridges', hint: 'Multi-contour stacked waves' },
    { id: 'baseline_glow', label: 'Pillar Glow', hint: 'Glowing rim + vertical beams' },
  ],
  radar: [
    { id: 'spider', label: 'Spider Web', hint: 'Polygon grid & fill' },
    { id: 'bullseye', label: 'Circular Grid', hint: 'Concentric ring web' },
    { id: 'petals', label: 'Polar Petals', hint: 'Colored radial sectors' },
    { id: 'spokes', label: 'Star Vectors', hint: 'Glowing axis beams' },
    { id: 'target_zone', label: 'Target Ring', hint: '75% benchmark overlay' },
    { id: 'contour', label: 'Smooth Contour', hint: 'Curved organic radar' },
    { id: 'compass', label: 'Compass Rose', hint: 'Degree ring + diamond spikes' },
    { id: 'dual_radar', label: 'Layered Mesh', hint: 'Inner & outer web comparison' },
  ],
};

export function getDefaultVariantForKind(kind: ChartKind): ChartVariant {
  return CHART_VARIANTS_BY_KIND[kind][0].id;
}

export interface ChartDataPoint {
  id: string;
  label: string;
  value: number;
  value2?: number;
  color: string;
}

export interface ChartBlockPayload {
  title: string;
  kind: ChartKind;
  variant?: ChartVariant;
  unit?: string;
  series1Label?: string;
  series2Label?: string;
  showDualSeries?: boolean;
  showValues?: boolean;
  showLegend?: boolean;
  inlineZen?: boolean;
  data: ChartDataPoint[];
}

const DEFAULT_COLORS = [
  '#059669',
  '#0284c7',
  '#f27f29',
  '#7c3aed',
  '#e11d48',
  '#0d9488',
  '#d97706',
  '#4f46e5',
];

export function createDefaultChartPayload(): ChartBlockPayload {
  return {
    title: 'Quarterly Performance Breakdown',
    kind: 'bar',
    variant: 'vertical',
    unit: '',
    series1Label: 'Actual',
    series2Label: 'Target',
    showDualSeries: false,
    showValues: true,
    showLegend: true,
    data: [
      { id: 'c1', label: 'Product', value: 42, value2: 38, color: '#059669' },
      { id: 'c2', label: 'Research', value: 28, value2: 25, color: '#0284c7' },
      { id: 'c3', label: 'Growth', value: 18, value2: 22, color: '#f27f29' },
      { id: 'c4', label: 'Operations', value: 12, value2: 15, color: '#7c3aed' },
    ],
  };
}

export function parseChartPayload(raw: string): ChartBlockPayload {
  const fallback = createDefaultChartPayload();
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallback;
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const kind: ChartKind = ['bar', 'line', 'pie', 'donut', 'area', 'radar'].includes(
      parsed.kind
    )
      ? parsed.kind
      : 'bar';

    // Map legacy stepped variants to their upgraded replacements
    const rawVariant =
      parsed.variant === 'stepped'
        ? 'callouts'
        : parsed.variant === 'stepped_area'
          ? 'target_area'
          : parsed.variant;

    const validVariants = CHART_VARIANTS_BY_KIND[kind].map((v) => v.id);
    const variant: ChartVariant = validVariants.includes(rawVariant)
      ? rawVariant
      : getDefaultVariantForKind(kind);

    const rawData = Array.isArray(parsed.data) ? parsed.data : fallback.data;
    const data: ChartDataPoint[] = rawData
      .slice(0, 24)
      .map((item: Record<string, unknown>, idx: number) => ({
        id:
          typeof item?.id === 'string' && item.id
            ? item.id
            : `pt_${idx}_${Date.now()}`,
        label:
          typeof item?.label === 'string' && item.label.trim()
            ? item.label
            : `Item ${idx + 1}`,
        value: Number.isFinite(Number(item?.value)) ? Number(item.value) : 0,
        value2: Number.isFinite(Number(item?.value2)) ? Number(item.value2) : 0,
        color:
          typeof item?.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(item.color)
            ? item.color
            : DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
      }));
    return {
      title:
        typeof parsed.title === 'string'
          ? parsed.title
          : 'Quarterly Performance Breakdown',
      kind,
      variant,
      unit: typeof parsed.unit === 'string' ? parsed.unit : '',
      series1Label:
        typeof parsed.series1Label === 'string' ? parsed.series1Label : 'Series 1',
      series2Label:
        typeof parsed.series2Label === 'string' ? parsed.series2Label : 'Series 2',
      showDualSeries: Boolean(parsed.showDualSeries),
      showValues: parsed.showValues !== false,
      showLegend: parsed.showLegend !== false,
      ...(parsed.inlineZen ? { inlineZen: true } : {}),
      data: data.length > 0 ? data : fallback.data,
    };
  } catch {
    return fallback;
  }
}

/**
 * Renders a crisp 42x26 mini visual SVG preview thumbnail for all 48 chart sub-options
 */
function VariantMiniPreview({
  variant,
  active,
}: {
  variant: ChartVariant;
  active: boolean;
}) {
  const c1 = active ? '#059669' : '#10b981';
  const c2 = active ? '#0284c7' : '#38bdf8';
  const c3 = active ? '#f27f29' : '#fb923c';
  const c4 = active ? '#7c3aed' : '#a78bfa';

  switch (variant) {
    // BAR VARIANTS (8)
    case 'vertical':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <rect x="5" y="5" width="6" height="18" rx="1.5" fill={c1} />
          <rect x="14" y="10" width="6" height="13" rx="1.5" fill={c2} />
          <rect x="23" y="13" width="6" height="10" rx="1.5" fill={c3} />
          <rect x="32" y="8" width="6" height="15" rx="1.5" fill={c4} />
        </svg>
      );
    case 'horizontal':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <rect x="4" y="4" width="34" height="4" rx="2" fill="#e2e8f0" opacity="0.45" />
          <rect x="4" y="4" width="30" height="4" rx="2" fill={c1} />
          <rect x="4" y="11" width="34" height="4" rx="2" fill="#e2e8f0" opacity="0.45" />
          <rect x="4" y="11" width="21" height="4" rx="2" fill={c2} />
          <rect x="4" y="18" width="34" height="4" rx="2" fill="#e2e8f0" opacity="0.45" />
          <rect x="4" y="18" width="14" height="4" rx="2" fill={c3} />
        </svg>
      );
    case 'capsule':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <rect x="6" y="3" width="6" height="20" rx="3" fill={c1} fillOpacity="0.2" />
          <rect x="6" y="7" width="6" height="16" rx="3" fill={c1} />
          <rect x="18" y="3" width="6" height="20" rx="3" fill={c2} fillOpacity="0.2" />
          <rect x="18" y="11" width="6" height="12" rx="3" fill={c2} />
          <rect x="30" y="3" width="6" height="20" rx="3" fill={c3} fillOpacity="0.2" />
          <rect x="30" y="14" width="6" height="9" rx="3" fill={c3} />
        </svg>
      );
    case 'lollipop':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <line x1="9" y1="23" x2="9" y2="7" stroke={c1} strokeWidth="2" />
          <circle cx="9" cy="7" r="3.2" fill={c1} />
          <line x1="18" y1="23" x2="18" y2="12" stroke={c2} strokeWidth="2" />
          <circle cx="18" cy="12" r="3.2" fill={c2} />
          <line x1="27" y1="23" x2="27" y2="15" stroke={c3} strokeWidth="2" />
          <circle cx="27" cy="15" r="3.2" fill={c3} />
          <line x1="35" y1="23" x2="35" y2="9" stroke={c4} strokeWidth="2" />
          <circle cx="35" cy="9" r="3.2" fill={c4} />
        </svg>
      );
    case 'waterfall':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <rect x="4" y="16" width="7" height="7" rx="1" fill={c1} />
          <rect x="13" y="11" width="7" height="6" rx="1" fill={c2} />
          <rect x="22" y="7" width="7" height="5" rx="1" fill={c3} />
          <rect x="31" y="4" width="7" height="19" rx="1" fill={c4} />
        </svg>
      );
    case 'ranked':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle cx="6" cy="6" r="2.5" fill={c1} />
          <rect x="11" y="4" width="26" height="4" rx="1.5" fill={c1} />
          <circle cx="6" cy="13" r="2.5" fill={c2} />
          <rect x="11" y="11" width="19" height="4" rx="1.5" fill={c2} />
          <circle cx="6" cy="20" r="2.5" fill={c3} />
          <rect x="11" y="18" width="12" height="4" rx="1.5" fill={c3} />
        </svg>
      );
    case 'cone_peak':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <polygon points="9,4 4,23 14,23" fill={c1} />
          <polygon points="19,9 14,23 24,23" fill={c2} />
          <polygon points="28,13 23,23 33,23" fill={c3} />
          <polygon points="36,7 31,23 40,23" fill={c4} />
        </svg>
      );
    case 'diverging':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <line x1="3" y1="13" x2="39" y2="13" stroke="#94a3b8" strokeWidth="1" strokeDasharray="2 1" />
          <rect x="6" y="4" width="6" height="9" rx="1" fill={c1} />
          <rect x="15" y="7" width="6" height="6" rx="1" fill={c2} />
          <rect x="24" y="13" width="6" height="7" rx="1" fill={c3} />
          <rect x="33" y="13" width="6" height="9" rx="1" fill={c4} />
        </svg>
      );

    // PIE VARIANTS (8)
    case 'classic':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M21 13 L21 3 A10 10 0 0 1 30.5 16 Z" fill={c1} />
          <path d="M21 13 L30.5 16 A10 10 0 0 1 13 19 Z" fill={c2} />
          <path d="M21 13 L13 19 A10 10 0 0 1 21 3 Z" fill={c3} />
        </svg>
      );
    case 'exploded':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M22.2 11.8 L22.2 2.8 A9 9 0 0 1 30.8 14.5 Z" fill={c1} />
          <path d="M21.5 14.2 L30 16.9 A9 9 0 0 1 14.2 19.5 Z" fill={c2} />
          <path d="M19.5 12.6 L12.2 18 A9 9 0 0 1 19.5 3.6 Z" fill={c3} />
        </svg>
      );
    case 'rose':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M21 13 L21 2 A11 11 0 0 1 31 13 Z" fill={c1} />
          <path d="M21 13 L29 13 A8 8 0 0 1 21 21 Z" fill={c2} />
          <path d="M21 13 L21 19 A6 6 0 0 1 15 13 Z" fill={c3} />
          <path d="M21 13 L12 13 A9 9 0 0 1 21 4 Z" fill={c4} />
        </svg>
      );
    case 'semi_pie':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M21 21 L9 21 A12 12 0 0 1 18 9.4 Z" fill={c1} />
          <path d="M21 21 L18 9.4 A12 12 0 0 1 28 11.3 Z" fill={c2} />
          <path d="M21 21 L28 11.3 A12 12 0 0 1 33 21 Z" fill={c3} />
        </svg>
      );
    case 'nested_pie':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle cx="21" cy="13" r="10" fill={c2} />
          <path d="M21 13 L21 3 A10 10 0 0 1 31 13 Z" fill={c1} />
          <circle cx="21" cy="13" r="5" fill={c3} stroke="#fff" strokeWidth="1" />
        </svg>
      );
    case 'spoke_wheel':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle cx="21" cy="13" r="7" fill={c1} />
          <path d="M21 13 L21 6 A7 7 0 0 1 28 13 Z" fill={c2} />
          <line x1="27" y1="9" x2="34" y2="5" stroke={c1} strokeWidth="1.3" />
          <circle cx="34" cy="5" r="2" fill={c1} />
          <line x1="15" y1="17" x2="8" y2="21" stroke={c3} strokeWidth="1.3" />
          <circle cx="8" cy="21" r="2" fill={c3} />
        </svg>
      );
    case 'spiral_pie':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M21 13 L21 7 A6 6 0 0 1 27 13 Z" fill={c4} />
          <path d="M21 13 L28.5 13 A7.5 7.5 0 0 1 21 20.5 Z" fill={c3} />
          <path d="M21 13 L21 22 A9 9 0 0 1 12 13 Z" fill={c2} />
          <path d="M21 13 L10 13 A11 11 0 0 1 21 2 Z" fill={c1} />
        </svg>
      );
    case 'sunburst':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle cx="21" cy="13" r="10.5" fill="none" stroke={c1} strokeWidth="2.5" strokeDasharray="24 8 14 6" />
          <circle cx="21" cy="13" r="6.8" fill={c2} />
          <path d="M21 13 L21 6.2 A6.8 6.8 0 0 1 27.8 13 Z" fill={c1} />
        </svg>
      );

    // DONUT VARIANTS (8)
    case 'ring':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle cx="21" cy="13" r="8.5" fill="none" stroke={c2} strokeWidth="4.5" />
          <path
            d="M21 4.5 A8.5 8.5 0 0 1 29.5 13"
            fill="none"
            stroke={c1}
            strokeWidth="4.5"
          />
          <path
            d="M29.5 13 A8.5 8.5 0 0 1 21 21.5"
            fill="none"
            stroke={c3}
            strokeWidth="4.5"
          />
        </svg>
      );
    case 'gauge':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path
            d="M10 20 A11 11 0 0 1 32 20"
            fill="none"
            stroke="#cbd5e1"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <path
            d="M10 20 A11 11 0 0 1 27 10.5"
            fill="none"
            stroke={c1}
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'concentric':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle cx="21" cy="13" r="10" fill="none" stroke={c1} strokeWidth="2.2" strokeDasharray="44 20" />
          <circle cx="21" cy="13" r="6.8" fill="none" stroke={c2} strokeWidth="2.2" strokeDasharray="28 20" />
          <circle cx="21" cy="13" r="3.6" fill="none" stroke={c3} strokeWidth="2.2" strokeDasharray="15 20" />
        </svg>
      );
    case 'segmented':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle
            cx="21"
            cy="13"
            r="8.5"
            fill="none"
            stroke={c1}
            strokeWidth="4.2"
            strokeDasharray="11 4"
          />
        </svg>
      );
    case 'variable_ring':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M21 3 A10 10 0 0 1 31 13 L26 13 A5 5 0 0 0 21 8 Z" fill={c1} />
          <path d="M29 13 A8 8 0 0 1 21 21 L21 18 A5 5 0 0 0 26 13 Z" fill={c2} />
          <path d="M21 20 A7 7 0 0 1 12 13 L16 13 A5 5 0 0 0 21 18 Z" fill={c3} />
        </svg>
      );
    case 'thin_halo':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle cx="21" cy="13" r="9" fill="none" stroke={c1} strokeWidth="1.8" />
          <circle cx="21" cy="4" r="2.2" fill={c1} />
          <circle cx="30" cy="13" r="2.2" fill={c2} />
          <circle cx="13" cy="17" r="2.2" fill={c3} />
        </svg>
      );
    case 'meter_arc':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path
            d="M14 20 A9 9 0 1 1 28 20"
            fill="none"
            stroke={c1}
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'double_donut':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle cx="21" cy="13" r="9.5" fill="none" stroke={c1} strokeWidth="3" strokeDasharray="34 12" />
          <circle cx="21" cy="13" r="5" fill="none" stroke={c2} strokeWidth="2.5" strokeDasharray="18 8" />
        </svg>
      );

    // LINE VARIANTS (8)
    case 'smooth':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path
            d="M4 20 C 12 6, 20 22, 28 10 C 33 4, 36 8, 39 5"
            fill="none"
            stroke={c1}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'straight':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <polyline
            points="4,20 14,8 25,16 38,5"
            fill="none"
            stroke={c2}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="8" r="2" fill={c2} />
          <circle cx="25" cy="16" r="2" fill={c2} />
        </svg>
      );
    case 'callouts':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path
            d="M4 20 C 14 9, 24 18, 37 7"
            fill="none"
            stroke={c1}
            strokeWidth="2"
          />
          <rect x="11" y="3" width="11" height="7" rx="3" fill={c1} />
          <rect x="27" y="2" width="11" height="7" rx="3" fill={c2} />
        </svg>
      );
    case 'dropline':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <line x1="12" y1="9" x2="12" y2="23" stroke={c1} strokeWidth="1.2" strokeDasharray="2 1" />
          <line x1="23" y1="14" x2="23" y2="23" stroke={c2} strokeWidth="1.2" strokeDasharray="2 1" />
          <line x1="34" y1="6" x2="34" y2="23" stroke={c3} strokeWidth="1.2" strokeDasharray="2 1" />
          <polyline points="4,19 12,9 23,14 34,6" fill="none" stroke={c1} strokeWidth="2" />
          <circle cx="12" cy="9" r="2.2" fill={c1} />
          <circle cx="23" cy="14" r="2.2" fill={c2} />
          <circle cx="34" cy="6" r="2.2" fill={c3} />
        </svg>
      );
    case 'dashed_avg':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <line x1="3" y1="13" x2="39" y2="13" stroke={c3} strokeWidth="1.4" strokeDasharray="3 2" />
          <path d="M4 20 Q 15 4, 24 15 T 38 6" fill="none" stroke={c1} strokeWidth="2.2" />
        </svg>
      );
    case 'envelope':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M4 15 L15 6 L27 11 L38 3 L38 11 L27 19 L15 14 L4 22 Z" fill={c2} fillOpacity="0.25" />
          <polyline points="4,18.5 15,10 27,15 38,7" fill="none" stroke={c2} strokeWidth="2" />
        </svg>
      );
    case 'glow_dots':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M5 19 C 14 7, 25 18, 36 6" fill="none" stroke={c1} strokeWidth="1.8" />
          <circle cx="15" cy="11" r="4.5" fill={c1} fillOpacity="0.25" />
          <circle cx="15" cy="11" r="2.2" fill={c1} />
          <circle cx="36" cy="6" r="4.5" fill={c2} fillOpacity="0.25" />
          <circle cx="36" cy="6" r="2.2" fill={c2} />
        </svg>
      );
    case 'multi_grid':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <line x1="12" y1="3" x2="12" y2="23" stroke="#cbd5e1" strokeWidth="0.8" strokeDasharray="1.5 1.5" />
          <line x1="28" y1="3" x2="28" y2="23" stroke="#cbd5e1" strokeWidth="0.8" strokeDasharray="1.5 1.5" />
          <line x1="4" y1="10" x2="38" y2="10" stroke="#cbd5e1" strokeWidth="0.8" strokeDasharray="1.5 1.5" />
          <polyline points="4,20 12,10 28,15 38,5" fill="none" stroke={c4} strokeWidth="2.2" />
        </svg>
      );

    // AREA VARIANTS (8)
    case 'smooth_area':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path
            d="M4 22 L4 18 C12 6, 22 19, 38 5 L38 22 Z"
            fill={c1}
            fillOpacity="0.32"
          />
          <path d="M4 18 C12 6, 22 19, 38 5" fill="none" stroke={c1} strokeWidth="2" />
        </svg>
      );
    case 'sharp_area':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <polygon points="4,22 4,18 14,7 26,15 38,5 38,22" fill={c2} fillOpacity="0.32" />
          <polyline points="4,18 14,7 26,15 38,5" fill="none" stroke={c2} strokeWidth="2" />
        </svg>
      );
    case 'target_area':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path
            d="M4 22 L4 17 C14 5, 25 17, 38 6 L38 22 Z"
            fill={c1}
            fillOpacity="0.28"
          />
          <line x1="3" y1="11" x2="39" y2="11" stroke={c3} strokeWidth="1.4" strokeDasharray="3 2" />
          <path d="M4 17 C14 5, 25 17, 38 6" fill="none" stroke={c1} strokeWidth="2" />
        </svg>
      );
    case 'stream':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path
            d="M4 13 C12 5, 26 6, 38 13 C26 20, 12 21, 4 13 Z"
            fill={c4}
            fillOpacity="0.45"
            stroke={c4}
            strokeWidth="1.5"
          />
        </svg>
      );
    case 'layered_wave':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M4 22 L4 12 Q18 2, 38 10 L38 22 Z" fill={c2} fillOpacity="0.28" />
          <path d="M4 22 L4 16 Q22 8, 38 6 L38 22 Z" fill={c1} fillOpacity="0.45" />
        </svg>
      );
    case 'striped_area':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <polygon points="4,22 4,17 15,9 15,22" fill={c1} fillOpacity="0.55" />
          <polygon points="15,22 15,9 27,14 27,22" fill={c2} fillOpacity="0.55" />
          <polygon points="27,22 27,14 38,5 38,22" fill={c3} fillOpacity="0.55" />
        </svg>
      );
    case 'ridge_waves':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M4 22 Q 16 4, 38 16 L38 22 Z" fill={c4} fillOpacity="0.25" stroke={c4} strokeWidth="1.2" />
          <path d="M4 22 Q 20 8, 38 12 L38 22 Z" fill={c2} fillOpacity="0.3" stroke={c2} strokeWidth="1.2" />
          <path d="M4 22 Q 24 12, 38 7 L38 22 Z" fill={c1} fillOpacity="0.35" stroke={c1} strokeWidth="1.4" />
        </svg>
      );
    case 'baseline_glow':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path d="M4 22 L4 17 L15 8 L27 14 L38 5 L38 22 Z" fill={c1} fillOpacity="0.22" />
          <line x1="15" y1="8" x2="15" y2="22" stroke={c1} strokeWidth="1.5" />
          <line x1="27" y1="14" x2="27" y2="22" stroke={c2} strokeWidth="1.5" />
          <polyline points="4,17 15,8 27,14 38,5" fill="none" stroke={c1} strokeWidth="2.2" />
        </svg>
      );

    // RADAR VARIANTS (8)
    case 'spider':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <polygon
            points="21,3 31,10 27,22 15,22 11,10"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="1"
          />
          <polygon
            points="21,5 29,11 25,20 16,18 14,10"
            fill={c1}
            fillOpacity="0.35"
            stroke={c1}
            strokeWidth="1.6"
          />
        </svg>
      );
    case 'bullseye':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle cx="21" cy="13" r="9.5" fill="none" stroke="#94a3b8" strokeWidth="1" />
          <circle cx="21" cy="13" r="5" fill="none" stroke="#94a3b8" strokeWidth="0.8" />
          <polygon
            points="21,4 29,12 24,20 14,16"
            fill={c2}
            fillOpacity="0.35"
            stroke={c2}
            strokeWidth="1.6"
          />
        </svg>
      );
    case 'petals':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <polygon points="21,13 17,3 25,3" fill={c1} fillOpacity="0.7" />
          <polygon points="21,13 31,9 31,17" fill={c2} fillOpacity="0.7" />
          <polygon points="21,13 25,23 17,23" fill={c3} fillOpacity="0.7" />
          <polygon points="21,13 11,17 11,9" fill={c4} fillOpacity="0.7" />
        </svg>
      );
    case 'spokes':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <line x1="21" y1="13" x2="21" y2="3" stroke={c1} strokeWidth="2" />
          <circle cx="21" cy="3" r="2" fill={c1} />
          <line x1="21" y1="13" x2="30" y2="18" stroke={c2} strokeWidth="2" />
          <circle cx="30" cy="18" r="2" fill={c2} />
          <line x1="21" y1="13" x2="12" y2="19" stroke={c3} strokeWidth="2" />
          <circle cx="12" cy="19" r="2" fill={c3} />
        </svg>
      );
    case 'target_zone':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle
            cx="21"
            cy="13"
            r="8.5"
            fill="none"
            stroke={c3}
            strokeWidth="1.3"
            strokeDasharray="2.5 1.5"
          />
          <polygon
            points="21,4 29,13 21,21 14,13"
            fill={c1}
            fillOpacity="0.32"
            stroke={c1}
            strokeWidth="1.5"
          />
        </svg>
      );
    case 'contour':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <path
            d="M21 4 C28 4, 31 9, 29 15 C27 21, 16 22, 13 16 C10 10, 15 4, 21 4 Z"
            fill={c4}
            fillOpacity="0.35"
            stroke={c4}
            strokeWidth="1.6"
          />
        </svg>
      );
    case 'compass':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <circle cx="21" cy="13" r="9.5" fill="none" stroke="#94a3b8" strokeWidth="1" strokeDasharray="2 2" />
          <polygon points="21,3 24,13 21,23 18,13" fill={c1} fillOpacity="0.75" />
          <polygon points="11,13 21,10 31,13 21,16" fill={c2} fillOpacity="0.75" />
        </svg>
      );
    case 'dual_radar':
      return (
        <svg viewBox="0 0 42 26" className="w-10 h-6 shrink-0">
          <polygon
            points="21,3 31,13 21,22 11,13"
            fill={c2}
            fillOpacity="0.2"
            stroke={c2}
            strokeWidth="1.2"
            strokeDasharray="2 1"
          />
          <polygon
            points="21,6 28,13 21,19 15,13"
            fill={c1}
            fillOpacity="0.4"
            stroke={c1}
            strokeWidth="1.5"
          />
        </svg>
      );
  }
}

interface ChartBlockProps {
  rawPayload: string;
  readOnly?: boolean;
  onRequestUnlockEdit?: () => void;
  onChangePayload: (nextRaw: string) => void;
}

export const ChartBlock = React.memo(function ChartBlock({
  rawPayload,
  readOnly = false,
  onRequestUnlockEdit,
  onChangePayload,
}: ChartBlockProps) {
  const payload = useMemo(() => parseChartPayload(rawPayload), [rawPayload]);
  const activeVariant: ChartVariant =
    payload.variant || getDefaultVariantForKind(payload.kind);

  // By default, keep the chart edit-locked so scrolling on mobile shows a clean chart without toolbar clutter
  const [showStylePicker, setShowStylePicker] = useState(false);
  const [controlsMinimized, setControlsMinimized] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [localUnlock, setLocalUnlock] = useState(false);
  const effectiveReadOnly = Boolean(readOnly && !localUnlock);
  const [editingData, setEditingData] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [csvDraft, setCsvDraft] = useState('');
  const [showCsvPaste, setShowCsvPaste] = useState(false);
  const [copiedSvg, setCopiedSvg] = useState(false);
  const svgRef = React.useRef<SVGSVGElement | null>(null);

  const hasCustomTitle = !isDefaultChartTitle(payload.title);

  const openFullscreenEdit = () => {
    setZenMode(false);
    if (readOnly) {
      setLocalUnlock(true);
      onRequestUnlockEdit?.();
    }
    setControlsMinimized(false);
    setIsFullscreen(true);
  };

  const openFullscreenZen = () => {
    setZenMode(true);
    setControlsMinimized(true);
    setShowStylePicker(false);
    setEditingData(false);
    setIsFullscreen(true);
  };

  const exitFullscreen = () => {
    setZenMode(false);
    setControlsMinimized(true);
    setShowStylePicker(false);
    setEditingData(false);
    setIsFullscreen(false);
  };

  const commit = (patch: Partial<ChartBlockPayload>) => {
    const next: ChartBlockPayload = { ...payload, ...patch };
    onChangePayload(JSON.stringify(next));
  };

  const total = useMemo(
    () =>
      payload.data.reduce((acc, d) => acc + Math.max(0, Number(d.value) || 0), 0),
    [payload.data]
  );

  const maxVal = useMemo(() => {
    let m = 1;
    for (const d of payload.data) {
      if (d.value > m) m = d.value;
      if (payload.showDualSeries && (d.value2 ?? 0) > m) m = d.value2 ?? 0;
    }
    return m;
  }, [payload.data, payload.showDualSeries]);

  const avgVal = useMemo(() => {
    if (payload.data.length === 0) return 0;
    return total / payload.data.length;
  }, [payload.data.length, total]);

  const formatNum = (v: number) => {
    const numStr = Number.isInteger(v) ? String(v) : v.toFixed(1);
    return payload.unit ? `${numStr}${payload.unit}` : numStr;
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const svgXml = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([svgXml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(payload.title || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyCsv = () => {
    const header = payload.showDualSeries
      ? `Label,${payload.series1Label || 'Value 1'},${payload.series2Label || 'Value 2'}`
      : `Label,${payload.series1Label || 'Value'}`;
    const rows = payload.data.map((d) =>
      payload.showDualSeries
        ? `${d.label},${d.value},${d.value2 ?? 0}`
        : `${d.label},${d.value}`
    );
    void navigator.clipboard.writeText([header, ...rows].join('\n'));
    setCopiedSvg(true);
    window.setTimeout(() => setCopiedSvg(false), 1200);
  };

  const handleApplyCsv = () => {
    const lines = csvDraft
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    const parsedPts: ChartDataPoint[] = [];
    lines.forEach((line, idx) => {
      const parts = line.includes('\t')
        ? line.split('\t')
        : line.split(',');
      if (parts.length >= 2) {
        const lbl = parts[0].trim();
        const v1 = Number(parts[1].trim().replace(/[^0-9.-]/g, ''));
        const v2 =
          parts.length >= 3
            ? Number(parts[2].trim().replace(/[^0-9.-]/g, ''))
            : 0;
        if (Number.isFinite(v1)) {
          parsedPts.push({
            id: `csv_${idx}_${Date.now()}`,
            label: lbl || `Row ${idx + 1}`,
            value: v1,
            value2: Number.isFinite(v2) ? v2 : 0,
            color: DEFAULT_COLORS[parsedPts.length % DEFAULT_COLORS.length],
          });
        }
      }
    });
    if (parsedPts.length > 0) {
      commit({
        data: parsedPts,
        showDualSeries: parsedPts.some((p) => (p.value2 ?? 0) !== 0),
      });
      setShowCsvPaste(false);
      setCsvDraft('');
    }
  };

  // ==========================================================================
  // 1. PIE & DONUT (16 VISUAL STYLES: 8 Pie + 8 Donut)
  // ==========================================================================
  const renderPieOrDonut = () => {
    const v = activeVariant;
    const cx = 150;
    const isHalf = v === 'semi_pie' || v === 'gauge';
    const isMeter270 = v === 'meter_arc';
    const cy = isHalf ? 175 : 120;
    const baseOuterR = isHalf ? 105 : 86;
    const safeTotal = total > 0 ? total : 1;
    const n = Math.max(1, payload.data.length);

    // Special Concentric Orbit Rings (Donut variant: concentric)
    if (v === 'concentric') {
      return (
        <svg
          ref={svgRef}
          viewBox="0 0 320 240"
          className="w-full max-w-[360px] h-56 mx-auto overflow-visible select-none"
        >
          {payload.data.slice(0, 6).map((d, idx) => {
            const ringR = 92 - idx * 13;
            if (ringR < 18) return null;
            const frac = Math.min(1, Math.max(0.04, d.value / maxVal));
            const sweep = frac * Math.PI * 1.55;
            const start = -Math.PI / 2;
            const end = start + sweep;
            const x1 = cx + ringR * Math.cos(start);
            const y1 = cy + ringR * Math.sin(start);
            const x2 = cx + ringR * Math.cos(end);
            const y2 = cy + ringR * Math.sin(end);
            const largeArc = sweep > Math.PI ? 1 : 0;
            return (
              <g
                key={d.id}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={ringR}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeOpacity={0.35}
                  strokeWidth={8}
                />
                <path
                  d={`M ${x1} ${y1} A ${ringR} ${ringR} 0 ${largeArc} 1 ${x2} ${y2}`}
                  fill="none"
                  stroke={d.color}
                  strokeWidth={hoveredIdx === idx ? 10 : 8}
                  strokeLinecap="round"
                />
                <text
                  x={cx - 6}
                  y={cy - ringR + 3}
                  textAnchor="end"
                  className="text-[9px] font-semibold fill-slate-600 dark:fill-slate-300"
                >
                  {d.label.slice(0, 12)} ({formatNum(d.value)})
                </text>
              </g>
            );
          })}
        </svg>
      );
    }

    const totalSweep = isHalf
      ? Math.PI
      : isMeter270
        ? Math.PI * 1.5
        : Math.PI * 2;
    let startAngle = isHalf
      ? -Math.PI
      : isMeter270
        ? -Math.PI * 1.25
        : -Math.PI / 2;
    const padAngle = v === 'segmented' ? 0.055 : 0;

    return (
      <svg
        ref={svgRef}
        viewBox="0 0 320 240"
        className="w-full max-w-[360px] h-56 mx-auto overflow-visible select-none"
      >
        {payload.data.map((d, idx) => {
          const val = Math.max(0, d.value);
          const frac = val / safeTotal;
          const rawAngle =
            v === 'rose' || v === 'spiral_pie'
              ? totalSweep / n
              : Math.max(0.002, frac * totalSweep);
          const segStart = startAngle + padAngle / 2;
          const segEnd = Math.max(segStart + 0.01, startAngle + rawAngle - padAngle / 2);
          startAngle += rawAngle;
          const midAngle = (segStart + segEnd) / 2;
          const isHovered = hoveredIdx === idx;

          const baseExplode = v === 'exploded' ? 7 : 0;
          const pushOffset = baseExplode + (isHovered ? 6 : 0);
          const ox = Math.cos(midAngle) * pushOffset;
          const oy = Math.sin(midAngle) * pushOffset;

          const outerR =
            v === 'rose'
              ? 26 + (val / maxVal) * (baseOuterR - 22)
              : v === 'spiral_pie'
                ? 36 + ((idx + 1) / n) * (baseOuterR - 30)
                : v === 'variable_ring'
                  ? 54 + (val / maxVal) * 38
                  : v === 'sunburst'
                    ? baseOuterR - 12
                    : baseOuterR;

          const innerR =
            payload.kind === 'donut'
              ? v === 'thin_halo'
                ? outerR - 11
                : v === 'gauge' || v === 'meter_arc'
                  ? 58
                  : v === 'double_donut'
                    ? 56
                    : 48
              : 0;

          const x1 = cx + outerR * Math.cos(segStart);
          const y1 = cy + outerR * Math.sin(segStart);
          const x2 = cx + outerR * Math.cos(segEnd);
          const y2 = cy + outerR * Math.sin(segEnd);
          const sweepAngle = segEnd - segStart;
          const largeArc = sweepAngle > Math.PI ? 1 : 0;

          let pathD = '';
          if (payload.data.length === 1 && !isHalf && !isMeter270) {
            pathD =
              innerR > 0
                ? `M ${cx} ${cy - outerR} A ${outerR} ${outerR} 0 1 1 ${cx - 0.01} ${cy - outerR} Z M ${cx} ${cy - innerR} A ${innerR} ${innerR} 0 1 0 ${cx - 0.01} ${cy - innerR} Z`
                : `M ${cx} ${cy - outerR} A ${outerR} ${outerR} 0 1 1 ${cx - 0.01} ${cy - outerR} Z`;
          } else if (innerR > 0) {
            const ix1 = cx + innerR * Math.cos(segEnd);
            const iy1 = cy + innerR * Math.sin(segEnd);
            const ix2 = cx + innerR * Math.cos(segStart);
            const iy2 = cy + innerR * Math.sin(segStart);
            pathD = [
              `M ${x1} ${y1}`,
              `A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2} ${y2}`,
              `L ${ix1} ${iy1}`,
              `A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix2} ${iy2}`,
              'Z',
            ].join(' ');
          } else {
            pathD = [
              `M ${cx} ${cy}`,
              `L ${x1} ${y1}`,
              `A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2} ${y2}`,
              'Z',
            ].join(' ');
          }

          // Sunburst outer ring segment
          const sunInnerR = outerR + 4;
          const sunOuterR = outerR + 14;
          const sx1 = cx + sunOuterR * Math.cos(segStart);
          const sy1 = cy + sunOuterR * Math.sin(segStart);
          const sx2 = cx + sunOuterR * Math.cos(segEnd);
          const sy2 = cy + sunOuterR * Math.sin(segEnd);
          const six1 = cx + sunInnerR * Math.cos(segEnd);
          const siy1 = cy + sunInnerR * Math.sin(segEnd);
          const six2 = cx + sunInnerR * Math.cos(segStart);
          const siy2 = cy + sunInnerR * Math.sin(segStart);
          const sunPathD = `M ${sx1} ${sy1} A ${sunOuterR} ${sunOuterR} 0 ${largeArc} 1 ${sx2} ${sy2} L ${six1} ${siy1} A ${sunInnerR} ${sunInnerR} 0 ${largeArc} 0 ${six2} ${siy2} Z`;

          // Double donut inner ring
          const ddOuterR = 49;
          const ddInnerR = 35;
          const ddx1 = cx + ddOuterR * Math.cos(segStart);
          const ddy1 = cy + ddOuterR * Math.sin(segStart);
          const ddx2 = cx + ddOuterR * Math.cos(segEnd);
          const ddy2 = cy + ddOuterR * Math.sin(segEnd);
          const ddix1 = cx + ddInnerR * Math.cos(segEnd);
          const ddiy1 = cy + ddInnerR * Math.sin(segEnd);
          const ddix2 = cx + ddInnerR * Math.cos(segStart);
          const ddiy2 = cy + ddInnerR * Math.sin(segStart);
          const ddPathD = `M ${ddx1} ${ddy1} A ${ddOuterR} ${ddOuterR} 0 ${largeArc} 1 ${ddx2} ${ddy2} L ${ddix1} ${ddiy1} A ${ddInnerR} ${ddInnerR} 0 ${largeArc} 0 ${ddix2} ${ddiy2} Z`;

          const labelR =
            innerR > 0 ? (outerR + innerR) / 2 : outerR * 0.64;
          const lx = cx + ox + labelR * Math.cos(midAngle);
          const ly = cy + oy + labelR * Math.sin(midAngle);
          const pct = Math.round(frac * 100);

          const spokeInnerX = cx + ox + (outerR - 4) * Math.cos(midAngle);
          const spokeInnerY = cy + oy + (outerR - 4) * Math.sin(midAngle);
          const spokeOuterX = cx + ox + (outerR + 18) * Math.cos(midAngle);
          const spokeOuterY = cy + oy + (outerR + 18) * Math.sin(midAngle);

          return (
            <g
              key={d.id}
              transform={`translate(${ox}, ${oy})`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer transition-transform duration-150"
            >
              <path
                d={pathD}
                fill={d.color}
                stroke="#ffffff"
                strokeWidth={v === 'exploded' ? 1.5 : 2}
                opacity={hoveredIdx === null || isHovered ? 0.95 : 0.68}
              />
              {v === 'sunburst' && (
                <path
                  d={sunPathD}
                  fill={d.color}
                  fillOpacity={0.55}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              )}
              {v === 'double_donut' && (
                <path
                  d={ddPathD}
                  fill={d.color}
                  fillOpacity={0.62}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              )}
              {v === 'thin_halo' && (
                <circle
                  cx={cx + ((outerR + innerR) / 2) * Math.cos(midAngle)}
                  cy={cy + ((outerR + innerR) / 2) * Math.sin(midAngle)}
                  r={isHovered ? 6 : 4.5}
                  fill={d.color}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              )}
              {v === 'spoke_wheel' && (
                <>
                  <line
                    x1={spokeInnerX}
                    y1={spokeInnerY}
                    x2={spokeOuterX}
                    y2={spokeOuterY}
                    stroke={d.color}
                    strokeWidth={1.8}
                  />
                  <circle
                    cx={spokeOuterX}
                    cy={spokeOuterY}
                    r={3.5}
                    fill={d.color}
                  />
                  <text
                    x={spokeOuterX + (Math.cos(midAngle) >= 0 ? 6 : -6)}
                    y={spokeOuterY + 3}
                    textAnchor={Math.cos(midAngle) >= 0 ? 'start' : 'end'}
                    className="text-[9px] font-bold fill-slate-700 dark:fill-slate-200"
                  >
                    {d.label.slice(0, 10)} ({pct}%)
                  </text>
                </>
              )}
              {payload.showValues &&
                pct >= 7 &&
                v !== 'thin_halo' &&
                v !== 'spoke_wheel' && (
                  <text
                    x={lx}
                    y={ly}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="text-[10px] font-bold fill-white pointer-events-none drop-shadow-xs"
                  >
                    {pct}%
                  </text>
                )}
            </g>
          );
        })}

        {v === 'nested_pie' && (
          <g className="pointer-events-none">
            <circle
              cx={cx}
              cy={cy}
              r={28}
              fill="#0f172a"
              fillOpacity={0.82}
              stroke="#ffffff"
              strokeWidth={2}
            />
            <text
              x={cx}
              y={cy - 3}
              textAnchor="middle"
              className="text-[8px] uppercase font-bold fill-emerald-300"
            >
              Total
            </text>
            <text
              x={cx}
              y={cy + 10}
              textAnchor="middle"
              className="text-[11px] font-extrabold fill-white"
            >
              {formatNum(total)}
            </text>
          </g>
        )}

        {payload.kind === 'donut' && (
          <g className="pointer-events-none">
            <text
              x={cx}
              y={isHalf ? cy - 24 : cy - 6}
              textAnchor="middle"
              className="text-[10px] uppercase tracking-wider fill-slate-400 font-semibold"
            >
              {hoveredIdx !== null && payload.data[hoveredIdx]
                ? payload.data[hoveredIdx].label
                : 'Total'}
            </text>
            <text
              x={cx}
              y={isHalf ? cy - 6 : cy + 12}
              textAnchor="middle"
              className="text-sm font-extrabold fill-slate-800 dark:fill-slate-100"
            >
              {hoveredIdx !== null && payload.data[hoveredIdx]
                ? formatNum(payload.data[hoveredIdx].value)
                : formatNum(total)}
            </text>
          </g>
        )}
      </svg>
    );
  };

  // ==========================================================================
  // 2. BAR CHARTS (8 VISUAL STYLES)
  // ==========================================================================
  const renderBarChart = () => {
    const v = activeVariant as BarVariant;

    if (v === 'horizontal' || v === 'ranked') {
      const sortedData =
        v === 'ranked'
          ? [...payload.data].sort((a, b) => b.value - a.value)
          : payload.data;
      const safeTotal = total > 0 ? total : 1;

      return (
        <div className="w-full max-w-[520px] mx-auto py-2 px-1 space-y-2.5">
          {sortedData.map((d, idx) => {
            const pctOfMax = Math.min(100, Math.max(3, (Math.max(0, d.value) / maxVal) * 100));
            const pctOfTotal = Math.round((Math.max(0, d.value) / safeTotal) * 100);
            const pct2 =
              payload.showDualSeries && (d.value2 ?? 0) > 0
                ? Math.min(100, Math.max(3, ((d.value2 ?? 0) / maxVal) * 100))
                : 0;

            return (
              <div
                key={d.id}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className={`rounded-xl transition-colors ${
                  v === 'ranked'
                    ? 'p-2.5 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800'
                    : 'py-0.5'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    {v === 'ranked' ? (
                      <span
                        className="w-5 h-5 rounded-md text-[10px] font-extrabold text-white flex items-center justify-center shrink-0"
                        style={{ backgroundColor: d.color }}
                      >
                        #{idx + 1}
                      </span>
                    ) : (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: d.color }}
                      />
                    )}
                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {d.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 font-mono text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {formatNum(d.value)}
                    </span>
                    {payload.showValues && (
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-700/70 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        {pctOfTotal}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="h-3 rounded-full bg-slate-200/75 dark:bg-slate-800 overflow-hidden relative">
                  <div
                    className="h-full w-full rounded-full jl-progress-fill"
                    style={{
                      transform: `scaleX(${Math.max(0, Math.min(1, pctOfMax / 100))})`,
                      backgroundColor: d.color,
                    }}
                  />
                </div>
                {payload.showDualSeries && pct2 > 0 && (
                  <div className="mt-1 flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-200/50 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full w-full rounded-full bg-slate-400 dark:bg-slate-500 jl-progress-fill"
                        style={{ transform: `scaleX(${Math.max(0, Math.min(1, pct2 / 100))})` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">
                      {payload.series2Label || 'Target'}: {formatNum(d.value2 ?? 0)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    const width = 380;
    const height = 225;
    const padLeft = 38;
    const padRight = 16;
    const padTop = 24;
    const padBottom = 38;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const n = Math.max(1, payload.data.length);
    const slotW = plotW / n;

    const scaleMax = v === 'waterfall' ? Math.max(total, 1) : maxVal;
    const gridSteps = [0, 0.25, 0.5, 0.75, 1];
    let runningSum = 0;
    const midY = padTop + plotH / 2;

    return (
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-[440px] h-56 mx-auto overflow-visible select-none"
      >
        {gridSteps.map((g) => {
          const y = padTop + plotH * (1 - g);
          const val = Math.round(scaleMax * g * 10) / 10;
          return (
            <g key={g}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray={g === 0 ? undefined : '3 3'}
                strokeWidth={1}
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="text-[9px] fill-slate-400 font-mono"
              >
                {val}
              </text>
            </g>
          );
        })}

        {v === 'diverging' && (
          <line
            x1={padLeft}
            y1={midY}
            x2={width - padRight}
            y2={midY}
            stroke="#64748b"
            strokeWidth={1.5}
            strokeDasharray="4 2"
          />
        )}

        {payload.data.map((d, idx) => {
          const val1 = Math.max(0, d.value);
          const h1 = Math.max(2, (val1 / scaleMax) * plotH);
          const prevSum = runningSum;
          runningSum += val1;

          const xCenter = padLeft + idx * slotW + slotW / 2;
          const barW = Math.min(
            38,
            Math.max(10, slotW * (payload.showDualSeries && v === 'vertical' ? 0.34 : 0.56))
          );

          const yTop =
            v === 'waterfall'
              ? padTop + plotH - (runningSum / scaleMax) * plotH
              : padTop + plotH - h1;

          const nextXCenter = padLeft + (idx + 1) * slotW + slotW / 2;

          // Diverging calculation relative to mean
          const delta = val1 - avgVal;
          const maxDelta = Math.max(maxVal - avgVal, avgVal, 1);
          const divH = Math.max(4, (Math.abs(delta) / maxDelta) * (plotH / 2 - 6));
          const divY = delta >= 0 ? midY - divH : midY;

          return (
            <g
              key={d.id}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              {v === 'capsule' && (
                <rect
                  x={xCenter - barW / 2}
                  y={padTop}
                  width={barW}
                  height={plotH}
                  rx={barW / 2}
                  fill={d.color}
                  fillOpacity={0.14}
                />
              )}

              {v === 'lollipop' ? (
                <>
                  <line
                    x1={xCenter}
                    y1={padTop + plotH}
                    x2={xCenter}
                    y2={yTop + 6}
                    stroke={d.color}
                    strokeWidth={3.5}
                    strokeLinecap="round"
                  />
                  <circle
                    cx={xCenter}
                    cy={yTop + 6}
                    r={hoveredIdx === idx ? 8.5 : 7}
                    fill={d.color}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                  <circle cx={xCenter} cy={yTop + 6} r={2.3} fill="#ffffff" />
                </>
              ) : v === 'cone_peak' ? (
                <polygon
                  points={`${xCenter},${yTop} ${xCenter - barW / 1.5},${padTop + plotH} ${xCenter + barW / 1.5},${padTop + plotH}`}
                  fill={d.color}
                  opacity={hoveredIdx === null || hoveredIdx === idx ? 0.92 : 0.65}
                />
              ) : v === 'diverging' ? (
                <rect
                  x={xCenter - barW / 2}
                  y={divY}
                  width={barW}
                  height={divH}
                  rx={4}
                  fill={d.color}
                  opacity={hoveredIdx === null || hoveredIdx === idx ? 0.95 : 0.65}
                />
              ) : (
                <rect
                  x={
                    payload.showDualSeries && v === 'vertical'
                      ? xCenter - barW - 2
                      : xCenter - barW / 2
                  }
                  y={yTop}
                  width={barW}
                  height={h1}
                  rx={v === 'capsule' ? barW / 2 : 5}
                  fill={d.color}
                  opacity={hoveredIdx === null || hoveredIdx === idx ? 0.95 : 0.65}
                />
              )}

              {v === 'waterfall' && idx < payload.data.length - 1 && (
                <line
                  x1={xCenter + barW / 2}
                  y1={yTop}
                  x2={nextXCenter - barW / 2}
                  y2={yTop}
                  stroke="#94a3b8"
                  strokeWidth={1.2}
                  strokeDasharray="2 2"
                />
              )}

              {payload.showDualSeries && v === 'vertical' && (
                <rect
                  x={xCenter + 2}
                  y={padTop + plotH - Math.max(2, (Math.max(0, d.value2 ?? 0) / scaleMax) * plotH)}
                  width={barW}
                  height={Math.max(2, (Math.max(0, d.value2 ?? 0) / scaleMax) * plotH)}
                  rx={5}
                  fill="#94a3b8"
                  opacity={0.75}
                />
              )}

              {payload.showValues && (
                <text
                  x={
                    payload.showDualSeries && v === 'vertical'
                      ? xCenter - barW / 2 - 2
                      : xCenter
                  }
                  y={
                    v === 'diverging'
                      ? delta >= 0
                        ? Math.max(11, divY - 4)
                        : Math.min(height - 24, divY + divH + 10)
                      : Math.max(11, yTop - 5)
                  }
                  textAnchor="middle"
                  className="text-[9px] font-bold fill-slate-700 dark:fill-slate-200 font-mono"
                >
                  {v === 'diverging'
                    ? `${delta >= 0 ? '+' : ''}${Math.round(delta * 10) / 10}`
                    : v === 'waterfall' && prevSum > 0
                      ? `+${formatNum(d.value)}`
                      : formatNum(d.value)}
                </text>
              )}

              <text
                x={xCenter}
                y={height - 14}
                textAnchor="middle"
                className="text-[10px] fill-slate-500 dark:fill-slate-400 font-medium"
              >
                {d.label.length > 10 ? `${d.label.slice(0, 9)}…` : d.label}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  // ==========================================================================
  // 3. LINE & AREA CHARTS (16 VISUAL STYLES: 8 Line + 8 Area)
  // ==========================================================================
  const renderLineOrAreaChart = () => {
    const v = activeVariant;
    const width = 380;
    const height = 225;
    const padLeft = 38;
    const padRight = 16;
    const padTop = 26;
    const padBottom = 38;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const n = Math.max(1, payload.data.length);
    const baselineY = padTop + plotH;
    const centerAxisY = padTop + plotH / 2;

    const pts1 = payload.data.map((d, idx) => {
      const x =
        n === 1 ? padLeft + plotW / 2 : padLeft + (idx / (n - 1)) * plotW;
      const y =
        padTop + plotH - (Math.max(0, d.value) / maxVal) * plotH;
      return { x, y, d, idx };
    });

    const pts2 = payload.data.map((d, idx) => {
      const x =
        n === 1 ? padLeft + plotW / 2 : padLeft + (idx / (n - 1)) * plotW;
      const y =
        padTop + plotH - (Math.max(0, d.value2 ?? 0) / maxVal) * plotH;
      return { x, y, d, idx };
    });

    const buildSmoothPath = (pts: { x: number; y: number }[]) => {
      if (pts.length === 0) return '';
      if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
      let d = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cpx1 = p0.x + (p1.x - p0.x) * 0.45;
        const cpy1 = p0.y;
        const cpx2 = p0.x + (p1.x - p0.x) * 0.55;
        const cpy2 = p1.y;
        d += ` C ${cpx1} ${cpy1}, ${cpx2} ${cpy2}, ${p1.x} ${p1.y}`;
      }
      return d;
    };

    const isSmooth =
      v === 'smooth' ||
      v === 'callouts' ||
      v === 'dropline' ||
      v === 'dashed_avg' ||
      v === 'glow_dots' ||
      v === 'smooth_area' ||
      v === 'target_area' ||
      v === 'layered_wave' ||
      v === 'ridge_waves';

    const primaryLinePath = isSmooth
      ? buildSmoothPath(pts1)
      : pts1.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

    const primaryAreaPath =
      pts1.length > 0
        ? `${primaryLinePath} L ${pts1[pts1.length - 1].x} ${baselineY} L ${pts1[0].x} ${baselineY} Z`
        : '';

    const streamTopPts = pts1.map((p) => {
      const halfH = ((baselineY - p.y) / 2) * 0.85;
      return { x: p.x, y: centerAxisY - halfH };
    });
    const streamBotPts = [...pts1].reverse().map((p) => {
      const halfH = ((baselineY - p.y) / 2) * 0.85;
      return { x: p.x, y: centerAxisY + halfH };
    });
    const streamPath =
      streamTopPts.length > 1
        ? `${buildSmoothPath(streamTopPts)} L ${streamBotPts[0].x} ${streamBotPts[0].y} ${streamBotPts
            .slice(1)
            .map((p) => `L ${p.x} ${p.y}`)
            .join(' ')} Z`
        : '';

    const envTop = pts1.map((p) => ({ x: p.x, y: Math.max(padTop, p.y - 18) }));
    const envBot = [...pts1]
      .reverse()
      .map((p) => ({ x: p.x, y: Math.min(baselineY, p.y + 18) }));
    const envelopePath =
      envTop.length > 1
        ? `${envTop.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')} ${envBot
            .map((p) => `L ${p.x} ${p.y}`)
            .join(' ')} Z`
        : '';

    const avgY = padTop + plotH - (avgVal / maxVal) * plotH;
    const gridSteps = [0, 0.25, 0.5, 0.75, 1];

    return (
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-[440px] h-56 mx-auto overflow-visible select-none"
      >
        <defs>
          <linearGradient id="chartAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#059669" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#059669" stopOpacity="0.03" />
          </linearGradient>
          <linearGradient id="chartWaveEchoGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0284c7" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.06" />
          </linearGradient>
        </defs>

        {gridSteps.map((g) => {
          const y = padTop + plotH * (1 - g);
          const val = Math.round(maxVal * g * 10) / 10;
          return (
            <g key={g}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray={g === 0 ? undefined : '3 3'}
                strokeWidth={1}
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="text-[9px] fill-slate-400 font-mono"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Vertical coordinate matrix lines for multi_grid & target_area */}
        {(v === 'multi_grid' || v === 'target_area') &&
          pts1.map((p) => (
            <line
              key={`vgrid_${p.d.id}`}
              x1={p.x}
              y1={padTop}
              x2={p.x}
              y2={baselineY}
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
              strokeDasharray="2 2"
              strokeWidth={1}
            />
          ))}

        {/* Area variant: Horizon Ridges ('ridge_waves') */}
        {v === 'ridge_waves' &&
          pts1.length > 1 &&
          [0.45, 0.72, 1].map((scale, sIdx) => {
            const scaledPts = pts1.map((p) => ({
              x: p.x,
              y: padTop + plotH - (baselineY - p.y) * scale,
            }));
            const ridgeColors = ['#7c3aed', '#0284c7', '#059669'];
            return (
              <path
                key={scale}
                d={`${buildSmoothPath(scaledPts)} L ${pts1[pts1.length - 1].x} ${baselineY} L ${pts1[0].x} ${baselineY} Z`}
                fill={ridgeColors[sIdx]}
                fillOpacity={0.22}
                stroke={ridgeColors[sIdx]}
                strokeWidth={1.6}
              />
            );
          })}

        {/* Area variant: Harmonics Echo Wave */}
        {v === 'layered_wave' && pts1.length > 1 && (
          <path
            d={`${buildSmoothPath(
              pts1.map((p) => ({
                x: p.x,
                y: padTop + plotH - (baselineY - p.y) * 0.72,
              }))
            )} L ${pts1[pts1.length - 1].x} ${baselineY} L ${pts1[0].x} ${baselineY} Z`}
            fill="url(#chartWaveEchoGrad)"
          />
        )}

        {/* Area variant: Striped Color Zones */}
        {v === 'striped_area' &&
          pts1.slice(0, -1).map((p, idx) => {
            const nxt = pts1[idx + 1];
            return (
              <polygon
                key={p.d.id}
                points={`${p.x},${baselineY} ${p.x},${p.y} ${nxt.x},${nxt.y} ${nxt.x},${baselineY}`}
                fill={p.d.color}
                fillOpacity={0.42}
              />
            );
          })}

        {/* Area variant: Mirrored Stream */}
        {v === 'stream' && streamPath && (
          <path
            d={streamPath}
            fill="#7c3aed"
            fillOpacity={0.32}
            stroke="#7c3aed"
            strokeWidth={2}
          />
        )}

        {/* Standard Area Fills */}
        {payload.kind === 'area' &&
          v !== 'stream' &&
          v !== 'striped_area' &&
          v !== 'ridge_waves' &&
          primaryAreaPath && <path d={primaryAreaPath} fill="url(#chartAreaGrad)" />}

        {/* Area variant: Pillar Glow vertical beams */}
        {v === 'baseline_glow' &&
          pts1.map((p) => (
            <line
              key={`pillar_${p.d.id}`}
              x1={p.x}
              y1={p.y}
              x2={p.x}
              y2={baselineY}
              stroke={p.d.color}
              strokeWidth={2.5}
              strokeOpacity={0.55}
            />
          ))}

        {/* Line variant: Range Envelope Ribbon */}
        {v === 'envelope' && envelopePath && (
          <path d={envelopePath} fill="#0284c7" fillOpacity={0.18} />
        )}

        {/* Line variant: Stem Drop-Lines */}
        {v === 'dropline' &&
          pts1.map((p) => (
            <line
              key={`stem_${p.d.id}`}
              x1={p.x}
              y1={p.y}
              x2={p.x}
              y2={baselineY}
              stroke={p.d.color}
              strokeWidth={1.8}
              strokeDasharray="3 2"
            />
          ))}

        {/* Benchmark line for dashed_avg & target_area */}
        {(v === 'dashed_avg' || v === 'target_area') && (
          <g>
            <line
              x1={padLeft}
              y1={avgY}
              x2={width - padRight}
              y2={avgY}
              stroke="#f27f29"
              strokeWidth={1.6}
              strokeDasharray="5 3"
            />
            <text
              x={width - padRight - 2}
              y={avgY - 4}
              textAnchor="end"
              className="text-[8px] font-bold fill-amber-600 dark:fill-amber-400 font-mono"
            >
              {v === 'target_area' ? 'TARGET' : 'AVG'} {formatNum(Math.round(avgVal * 10) / 10)}
            </text>
          </g>
        )}

        {/* Dual series line */}
        {payload.showDualSeries && pts2.length > 1 && (
          <path
            d={pts2.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')}
            fill="none"
            stroke="#94a3b8"
            strokeWidth={2}
            strokeDasharray="4 4"
          />
        )}

        {/* Primary Line Stroke */}
        {v !== 'stream' && v !== 'ridge_waves' && primaryLinePath && (
          <path
            d={primaryLinePath}
            fill="none"
            stroke={
              v === 'envelope'
                ? '#0284c7'
                : v === 'multi_grid'
                  ? '#7c3aed'
                  : '#059669'
            }
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Data Nodes & Labels */}
        {pts1.map((p) => {
          const nodeY =
            v === 'stream'
              ? centerAxisY - ((baselineY - p.y) / 2) * 0.85
              : p.y;
          const badgeText = formatNum(p.d.value);
          const badgeW = Math.max(24, badgeText.length * 6 + 10);

          return (
            <g
              key={p.d.id}
              onMouseEnter={() => setHoveredIdx(p.idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              {(v === 'glow_dots' || v === 'callouts') && (
                <circle
                  cx={p.x}
                  cy={nodeY}
                  r={hoveredIdx === p.idx ? 10 : 8}
                  fill={p.d.color || '#059669'}
                  fillOpacity={0.22}
                />
              )}
              <circle
                cx={p.x}
                cy={nodeY}
                r={hoveredIdx === p.idx ? 5.5 : 4}
                fill={p.d.color || '#059669'}
                stroke="#ffffff"
                strokeWidth={1.5}
              />

              {/* Floating Pill Callout Badges for 'callouts' */}
              {v === 'callouts' ? (
                <g transform={`translate(${p.x}, ${Math.max(12, nodeY - 16)})`}>
                  <rect
                    x={-badgeW / 2}
                    y={-8}
                    width={badgeW}
                    height={15}
                    rx={7.5}
                    fill={p.d.color || '#059669'}
                  />
                  <text
                    x={0}
                    y={2.5}
                    textAnchor="middle"
                    className="text-[8.5px] font-extrabold fill-white font-mono"
                  >
                    {badgeText}
                  </text>
                </g>
              ) : (
                payload.showValues && (
                  <text
                    x={p.x}
                    y={Math.max(11, nodeY - 8)}
                    textAnchor="middle"
                    className="text-[9px] font-bold fill-slate-700 dark:fill-slate-200 font-mono"
                  >
                    {badgeText}
                  </text>
                )
              )}

              <text
                x={p.x}
                y={height - 14}
                textAnchor="middle"
                className="text-[10px] fill-slate-500 dark:fill-slate-400 font-medium"
              >
                {p.d.label.length > 10 ? `${p.d.label.slice(0, 9)}…` : p.d.label}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  // ==========================================================================
  // 4. RADAR CHARTS (8 VISUAL STYLES)
  // ==========================================================================
  const renderRadarChart = () => {
    const v = activeVariant as RadarVariant;
    const cx = 160;
    const cy = 120;
    const r = 80;
    const n = Math.max(3, payload.data.length);
    const rings = [0.25, 0.5, 0.75, 1];

    const getPoint = (idx: number, normVal: number) => {
      const angle = -Math.PI / 2 + (idx / n) * Math.PI * 2;
      return {
        x: cx + r * normVal * Math.cos(angle),
        y: cy + r * normVal * Math.sin(angle),
        angle,
      };
    };

    const poly1Points = payload.data.map((d, idx) =>
      getPoint(idx, Math.max(0, d.value) / maxVal)
    );
    const poly1 = poly1Points.map((pt) => `${pt.x},${pt.y}`).join(' ');

    const polyOuterPoints = payload.data.map((d, idx) =>
      getPoint(idx, Math.min(1, (Math.max(0, d.value) / maxVal) * 0.7 + 0.25))
    );
    const polyOuter = polyOuterPoints.map((pt) => `${pt.x},${pt.y}`).join(' ');

    const buildClosedContour = (pts: { x: number; y: number }[]) => {
      if (pts.length < 3) return '';
      let d = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length; i++) {
        const curr = pts[i];
        const next = pts[(i + 1) % pts.length];
        const midX = (curr.x + next.x) / 2;
        const midY = (curr.y + next.y) / 2;
        d += ` Q ${curr.x} ${curr.y}, ${midX} ${midY}`;
      }
      return `${d} Z`;
    };

    return (
      <svg
        ref={svgRef}
        viewBox="0 0 320 240"
        className="w-full max-w-[360px] h-56 mx-auto overflow-visible select-none"
      >
        {rings.map((ring) =>
          v === 'bullseye' || v === 'petals' || v === 'contour' || v === 'compass' ? (
            <circle
              key={ring}
              cx={cx}
              cy={cy}
              r={r * ring}
              fill="none"
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
              strokeDasharray={v === 'compass' && ring === 1 ? '3 2' : undefined}
              strokeWidth={1}
            />
          ) : (
            <polygon
              key={ring}
              points={Array.from({ length: n })
                .map((_, idx) => {
                  const pt = getPoint(idx, ring);
                  return `${pt.x},${pt.y}`;
                })
                .join(' ')}
              fill="none"
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
              strokeWidth={1}
            />
          )
        )}

        {v === 'target_zone' && (
          <circle
            cx={cx}
            cy={cy}
            r={r * 0.75}
            fill="none"
            stroke="#f27f29"
            strokeWidth={1.6}
            strokeDasharray="4 3"
          />
        )}

        {Array.from({ length: n }).map((_, idx) => {
          const pt = getPoint(idx, 1);
          return (
            <line
              key={idx}
              x1={cx}
              y1={cy}
              x2={pt.x}
              y2={pt.y}
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
              strokeWidth={1}
            />
          );
        })}

        {v === 'dual_radar' && (
          <polygon
            points={polyOuter}
            fill="rgba(2, 132, 199, 0.16)"
            stroke="#0284c7"
            strokeWidth={1.5}
            strokeDasharray="3 2"
          />
        )}

        {v === 'petals' &&
          payload.data.map((d, idx) => {
            const norm = Math.max(0.08, d.value / maxVal);
            const petalR = r * norm;
            const halfStep = (Math.PI / n) * 0.72;
            const midA = -Math.PI / 2 + (idx / n) * Math.PI * 2;
            const x1 = cx + petalR * Math.cos(midA - halfStep);
            const y1 = cy + petalR * Math.sin(midA - halfStep);
            const x2 = cx + petalR * Math.cos(midA + halfStep);
            const y2 = cy + petalR * Math.sin(midA + halfStep);
            return (
              <path
                key={d.id}
                d={`M ${cx} ${cy} L ${x1} ${y1} A ${petalR} ${petalR} 0 0 1 ${x2} ${y2} Z`}
                fill={d.color}
                fillOpacity={0.72}
                stroke="#ffffff"
                strokeWidth={1.2}
              />
            );
          })}

        {v === 'compass' &&
          payload.data.map((d, idx) => {
            const norm = Math.max(0.1, d.value / maxVal);
            const tip = getPoint(idx, norm);
            const sideA = tip.angle + Math.PI / 2;
            const w = 7;
            const s1x = cx + w * Math.cos(sideA);
            const s1y = cy + w * Math.sin(sideA);
            const s2x = cx - w * Math.cos(sideA);
            const s2y = cy - w * Math.sin(sideA);
            return (
              <polygon
                key={d.id}
                points={`${s1x},${s1y} ${tip.x},${tip.y} ${s2x},${s2y}`}
                fill={d.color}
                fillOpacity={0.78}
                stroke="#ffffff"
                strokeWidth={1}
              />
            );
          })}

        {v === 'spokes' &&
          poly1Points.map((pt, idx) => (
            <line
              key={payload.data[idx].id}
              x1={cx}
              y1={cy}
              x2={pt.x}
              y2={pt.y}
              stroke={payload.data[idx].color}
              strokeWidth={3.5}
              strokeLinecap="round"
            />
          ))}

        {v === 'contour' && (
          <path
            d={buildClosedContour(poly1Points)}
            fill="#7c3aed"
            fillOpacity={0.28}
            stroke="#7c3aed"
            strokeWidth={2.2}
          />
        )}

        {(v === 'spider' ||
          v === 'bullseye' ||
          v === 'target_zone' ||
          v === 'dual_radar') && (
          <polygon
            points={poly1}
            fill={v === 'bullseye' ? 'rgba(2, 132, 199, 0.25)' : 'rgba(5, 150, 105, 0.25)'}
            stroke={v === 'bullseye' ? '#0284c7' : '#059669'}
            strokeWidth={2}
          />
        )}

        {payload.data.map((d, idx) => {
          const pt = getPoint(idx, Math.max(0, d.value) / maxVal);
          const labelPt = getPoint(idx, 1.2);
          return (
            <g key={d.id}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={v === 'spokes' ? 5 : 3.5}
                fill={d.color}
                stroke="#ffffff"
                strokeWidth={1.5}
              />
              <text
                x={labelPt.x}
                y={labelPt.y}
                textAnchor="middle"
                dominantBaseline="central"
                className="text-[10px] font-semibold fill-slate-600 dark:fill-slate-300"
              >
                {d.label.slice(0, 12)}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const currentVariants = CHART_VARIANTS_BY_KIND[payload.kind];

  const chartUi = (
    <div
      data-no-drawer-swipe={isFullscreen ? 'true' : undefined}
      style={
        isFullscreen
          ? {
              paddingTop: 'max(0.5rem, var(--jl-safe-top, 0px))',
              paddingBottom: 'max(0.5rem, var(--jl-safe-bottom, 0px))',
            }
          : undefined
      }
      className={
        isFullscreen
          ? 'fixed inset-0 sm:inset-4 z-[120] rounded-none sm:rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-y-auto flex flex-col'
          : payload.inlineZen
            ? 'jl-inline-block relative my-[var(--jl-box-gap-y)] border-0 bg-transparent shadow-none p-0 overflow-hidden'
            : 'jl-inline-block jl-box-compact relative border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden'
      }
      onClick={(e) => e.stopPropagation()}
    >
      {/* Floating Exit Zen Button in Zen Mode */}
      {isFullscreen && zenMode && (
        <button
          type="button"
          data-testid="exit-zen-btn"
          onClick={exitFullscreen}
          className="fixed top-3 right-3 z-[150] min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-lg text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Minimize2 className="w-4 h-4" />
          <span>Exit Zen</span>
        </button>
      )}

      {/* Inline Headerless Floating Corner Title & Controls */}
      {!isFullscreen && !payload.inlineZen && hasCustomTitle && (
        <InlineFloatingTitle title={payload.title} />
      )}
      {!isFullscreen && !payload.inlineZen && (
        <InlineFloatingControls
          accent="emerald"
          onZen={() => commit({ inlineZen: true })}
          onEditFullscreen={openFullscreenEdit}
          editTitle="Edit chart in full screen"
        />
      )}

      {/* Fullscreen Header (removed inline in UI-2) */}
      {!zenMode && isFullscreen && (
      <div className="px-2.5 sm:px-3.5 py-1.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 bg-slate-50/60 dark:bg-slate-900/50">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            {payload.kind === 'pie' || payload.kind === 'donut' ? (
              <PieChart className="w-3.5 h-3.5" />
            ) : payload.kind === 'radar' ? (
              <Radar className="w-3.5 h-3.5" />
            ) : payload.kind === 'line' || payload.kind === 'area' ? (
              <LineChart className="w-3.5 h-3.5" />
            ) : (
              <BarChart3 className="w-3.5 h-3.5" />
            )}
          </span>
          {isFullscreen ? (
            effectiveReadOnly ? (
              hasCustomTitle ? (
                <h4 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 leading-snug break-words min-w-0 flex-1">
                  {payload.title}
                </h4>
              ) : null
            ) : (
              <input
                type="text"
                data-testid="block-title-input"
                value={isDefaultChartTitle(payload.title) ? '' : payload.title}
                onChange={(e) => commit({ title: e.target.value })}
                placeholder="Chart title…"
                className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-500/40 rounded-lg px-2 py-1 min-w-0 flex-1"
              />
            )
          ) : hasCustomTitle ? (
            <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate min-w-0 flex-1">
              {payload.title}
            </h4>
          ) : null}
        </div>

        {/* Right Side: Inline = Zen + Merged Edit/Fullscreen | Fullscreen = Copy, Export, Lock, Done */}
        <div className="flex items-center gap-1 shrink-0">
          {!isFullscreen ? (
            <>
              <button
                type="button"
                data-testid="block-zen-btn"
                onClick={() => commit({ inlineZen: true })}
                title="Zen view (hide card frame inline)"
                aria-label="Zen view"
                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors"
              >
                <Eye className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="block-edit-fullscreen-btn"
                onClick={openFullscreenEdit}
                title="Edit chart in full screen"
                aria-label="Edit in full screen"
                className="min-w-[44px] min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-emerald-500/35 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleCopyCsv}
                title="Copy chart data as CSV"
                className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
              >
                {copiedSvg ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={handleExportSvg}
                title="Download chart as SVG"
                className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
              >
                <Download className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={openFullscreenZen}
                title="Zen view (read-only)"
                aria-label="Zen view"
                className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>

              {!effectiveReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setControlsMinimized((prev) => {
                      const next = !prev;
                      if (next) {
                        setShowStylePicker(false);
                        setEditingData(false);
                      }
                      return next;
                    });
                  }}
                  title={
                    controlsMinimized
                      ? 'Chart is edit-locked — tap to unlock chart types, styles & data editor'
                      : 'Lock chart editing controls'
                  }
                  className={`min-h-[44px] sm:min-h-[32px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    controlsMinimized
                      ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                      : 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {controlsMinimized ? (
                    <>
                      <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span className="hidden sm:inline">Locked</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span className="hidden sm:inline">Unlocked</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={exitFullscreen}
                title="Exit Full Screen Chart"
                aria-label="Exit Full Screen Chart"
                className="min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg border border-emerald-500/50 bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Done</span>
              </button>
            </>
          )}
        </div>
      </div>
      )}

      {/* Row 2: Split-Button Chart Type Strip ([Pie | ▾] [Donut | ▾] [Bar | ▾] [Line | ▾] [Area | ▾] [Radar | ▾]) + Edit Data */}
      {isFullscreen && !zenMode && !effectiveReadOnly && !controlsMinimized && (
        <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800/70 bg-white dark:bg-slate-900 flex items-center justify-between gap-1.5 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            {(['pie', 'donut', 'bar', 'line', 'area', 'radar'] as ChartKind[]).map(
              (k) => {
                const isActiveKind = payload.kind === k;
                return (
                  <div
                    key={k}
                    className={`inline-flex items-center rounded-lg border text-[11px] font-semibold overflow-hidden transition-colors ${
                      isActiveKind
                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {/* Main Left Button: switches chart type directly without popping open the styles dropdown */}
                    <button
                      type="button"
                      onClick={() => {
                        if (!isActiveKind) {
                          commit({
                            kind: k,
                            variant: getDefaultVariantForKind(k),
                          });
                        }
                        setShowStylePicker(false);
                      }}
                      title={`Switch to ${k} chart`}
                      className={`px-2 py-1 capitalize transition-colors ${
                        isActiveKind
                          ? 'hover:bg-emerald-700'
                          : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'
                      }`}
                    >
                      {k}
                    </button>

                    {/* Right Split-Dropdown Chevron Button (| ▾): toggles the 8 visual styles gallery for this chart type */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isActiveKind) {
                          setShowStylePicker((v) => !v);
                        } else {
                          commit({
                            kind: k,
                            variant: getDefaultVariantForKind(k),
                          });
                          setShowStylePicker(true);
                        }
                      }}
                      title={`Choose ${k} visual style (8 options)`}
                      className={`px-1.5 py-1 border-l inline-flex items-center justify-center transition-colors ${
                        isActiveKind
                          ? 'border-emerald-400/50 hover:bg-emerald-700 text-white'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <ChevronDown
                        className={`w-3 h-3 transition-transform ${
                          isActiveKind && showStylePicker ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                );
              }
            )}
          </div>

          <button
            type="button"
            onClick={() => setEditingData((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors shrink-0 ${
              editingData
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            <Pencil className="w-3 h-3" />
            <span>{editingData ? 'Hide Data' : 'Edit Data'}</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform ${
                editingData ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      )}

      {/* Collapsible Visual Sub-Option Gallery Strip: 4 columns on mobile (2 rows of 4), 8 columns on desktop */}
      {isFullscreen && !zenMode && !effectiveReadOnly && !controlsMinimized && showStylePicker && (
        <div className="px-2.5 sm:px-3.5 py-2 border-b border-slate-100 dark:border-slate-800/70 bg-slate-50/50 dark:bg-slate-950/40">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-emerald-500" />
              <span>
                {payload.kind.toUpperCase()} Styles ({currentVariants.length})
              </span>
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-slate-400 hidden sm:inline">
                {currentVariants.find((v) => v.id === activeVariant)?.hint}
              </span>
              <button
                type="button"
                onClick={() => setShowStylePicker(false)}
                className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5"
              >
                <span>Hide</span>
                <ChevronUp className="w-3 h-3" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-4 md:grid-cols-8 gap-1.5">
            {currentVariants.map((opt) => {
              const isSelected = activeVariant === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => commit({ variant: opt.id })}
                  title={opt.hint}
                  className={`flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-xl border text-center m3-spring min-w-0 ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-800 dark:text-teal-200 shadow-2xs ring-1 ring-emerald-500/30'
                      : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/70 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <VariantMiniPreview variant={opt.id} active={isSelected} />
                  <span className="text-[9.5px] sm:text-[10px] font-bold leading-tight truncate w-full">
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Visual Chart Canvas + Legend (locked static preview in note mode via CanvasPreviewLock) */}
      <CanvasPreviewLock
        locked={!isFullscreen}
        label="Chart preview"
        onOpenFullscreen={() => setIsFullscreen(true)}
        className="w-full"
      >
      <div
        className={`flex flex-col md:flex-row items-center gap-3 ${
          isFullscreen
            ? 'p-4'
            : payload.inlineZen
              ? 'p-2 min-h-[96px]'
              : 'px-2 pb-2 pt-8 min-h-[96px]'
        }`}
      >
        <div className="w-full flex-1 min-w-0">
          {payload.kind === 'pie' || payload.kind === 'donut'
            ? renderPieOrDonut()
            : payload.kind === 'bar'
              ? renderBarChart()
              : payload.kind === 'radar'
                ? renderRadarChart()
                : renderLineOrAreaChart()}
        </div>

        {payload.showLegend &&
          !(
            payload.kind === 'bar' &&
            (activeVariant === 'horizontal' || activeVariant === 'ranked')
          ) && (
            <div className="w-full md:w-48 shrink-0 space-y-1.5 border-t md:border-t-0 md:border-l border-slate-100 dark:border-slate-800 pt-3 md:pt-0 md:pl-4">
              {payload.data.map((d, idx) => {
                const pct =
                  total > 0 ? Math.round((Math.max(0, d.value) / total) * 100) : 0;
                return (
                  <div
                    key={d.id}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-xs transition-colors ${
                      hoveredIdx === idx
                        ? 'bg-slate-100 dark:bg-slate-800/80'
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: d.color }}
                      />
                      <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                        {d.label}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                      {formatNum(d.value)}
                      <span className="text-slate-400 ml-1">({pct}%)</span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
      </div>
      </CanvasPreviewLock>
      {!isFullscreen && payload.inlineZen && (
        <button
          type="button"
          data-testid="exit-zen-btn"
          onClick={(e) => {
            e.stopPropagation();
            commit({ inlineZen: false });
          }}
          aria-label="Show block card"
          title="Exit Zen view"
          className="absolute top-0 right-0 z-20 min-w-[44px] min-h-[44px] flex items-start justify-end p-1.5 bg-transparent opacity-25 hover:opacity-100 focus-visible:opacity-100 transition-opacity"
        >
          <span className="w-6 h-6 rounded-full bg-slate-900/70 dark:bg-slate-100/80 text-white dark:text-slate-900 flex items-center justify-center shadow-sm">
            <EyeOff className="w-3 h-3" />
          </span>
        </button>
      )}

      {/* Collapsible Interactive Data Editor Drawer */}
      {isFullscreen && !zenMode && editingData && !effectiveReadOnly && !controlsMinimized && (
        <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-3 flex-wrap">
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                <span>Unit:</span>
                <input
                  type="text"
                  value={payload.unit || ''}
                  onChange={(e) => commit({ unit: e.target.value })}
                  placeholder="%, $, hrs"
                  className="w-16 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(payload.showValues)}
                  onChange={(e) => commit({ showValues: e.target.checked })}
                  className="rounded text-emerald-600"
                />
                <span>Show Values</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(payload.showLegend)}
                  onChange={(e) => commit({ showLegend: e.target.checked })}
                  className="rounded text-emerald-600"
                />
                <span>Legend</span>
              </label>
              {(payload.kind === 'bar' || payload.kind === 'line') && (
                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(payload.showDualSeries)}
                    onChange={(e) =>
                      commit({ showDualSeries: e.target.checked })
                    }
                    className="rounded text-emerald-600"
                  />
                  <span>Compare 2nd Series</span>
                </label>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowCsvPaste((v) => !v)}
                className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                {showCsvPaste ? 'Hide CSV Import' : 'Paste CSV / Table'}
              </button>
              <button
                type="button"
                onClick={() => setEditingData(false)}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-0.5"
              >
                <span>Hide Data</span>
                <ChevronUp className="w-3 h-3" />
              </button>
            </div>
          </div>

          {showCsvPaste && (
            <div className="space-y-1.5">
              <textarea
                value={csvDraft}
                onChange={(e) => setCsvDraft(e.target.value)}
                rows={3}
                placeholder={'Product, 42\nResearch, 28\nGrowth, 18'}
                className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
              />
              <button
                type="button"
                onClick={handleApplyCsv}
                className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                Apply CSV Data
              </button>
            </div>
          )}

          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {payload.data.map((d, idx) => (
              <div key={d.id} className="flex items-center gap-2">
                <CustomColorCodeButton
                  value={d.color}
                  label={`${d.label || 'Series'} color`}
                  onChange={(hex) => {
                    const next = [...payload.data];
                    next[idx] = { ...d, color: hex };
                    commit({ data: next });
                  }}
                  renderTrigger={({ toggle }) => (
                    <button
                      type="button"
                      onClick={toggle}
                      title="Pick or enter custom color code"
                      className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-600 cursor-pointer shrink-0 flex items-center justify-center relative group"
                      style={{ backgroundColor: d.color }}
                    >
                      <span className="opacity-0 group-hover:opacity-100 text-[9px] font-black text-white drop-shadow">#</span>
                    </button>
                  )}
                />
                <input
                  type="text"
                  value={d.label}
                  onChange={(e) => {
                    const next = [...payload.data];
                    next[idx] = { ...d, label: e.target.value };
                    commit({ data: next });
                  }}
                  placeholder="Label"
                  className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
                <input
                  type="number"
                  step="any"
                  value={d.value}
                  onChange={(e) => {
                    const next = [...payload.data];
                    next[idx] = { ...d, value: Number(e.target.value) || 0 };
                    commit({ data: next });
                  }}
                  placeholder="Value"
                  className="w-20 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
                {payload.showDualSeries && (
                  <input
                    type="number"
                    step="any"
                    value={d.value2 ?? 0}
                    onChange={(e) => {
                      const next = [...payload.data];
                      next[idx] = { ...d, value2: Number(e.target.value) || 0 };
                      commit({ data: next });
                    }}
                    placeholder="Series 2"
                    className="w-20 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                )}
                <button
                  type="button"
                  disabled={payload.data.length <= 1}
                  onClick={() => {
                    const next = payload.data.filter((_, i) => i !== idx);
                    commit({ data: next });
                  }}
                  className="p-1 text-slate-400 hover:text-rose-500 disabled:opacity-30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const nextIdx = payload.data.length;
              commit({
                data: [
                  ...payload.data,
                  {
                    id: `pt_${Date.now()}`,
                    label: `Segment ${nextIdx + 1}`,
                    value: 15,
                    value2: 12,
                    color: DEFAULT_COLORS[nextIdx % DEFAULT_COLORS.length],
                  },
                ],
              });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-600"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Row</span>
          </button>
        </div>
      )}
    </div>
  );

  if (isFullscreen && typeof document !== 'undefined') {
    return createPortal(chartUi, document.body);
  }
  return chartUi;
});
