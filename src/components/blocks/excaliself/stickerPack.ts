import { STICKER_MARKERS } from '../mindmap/types';
import type { ExcaliElement } from './types';

export type StickerCategory = 'Focus' | 'Status' | 'Study HI/EN' | 'Plan' | 'Shapes';

export interface CanvasStickerSpec {
  id: string;
  label: string;
  category: StickerCategory;
  accent: string;
  bg: string;
  kind: 'badge' | 'stamp' | 'icon';
  iconId:
    | 'star'
    | 'check'
    | 'target'
    | 'bolt'
    | 'bulb'
    | 'flame'
    | 'clock'
    | 'alert'
    | 'bookmark'
    | 'award'
    | 'heart'
    | 'shield'
    | 'globe'
    | 'book'
    | 'calendar'
    | 'sparkle';
  shortText?: string;
}

/**
 * Original vector sticker pack shared with Note MindMap marker concepts (STICKER_MARKERS),
 * extended with bilingual Hindi/English study stamps rendered natively on Canvas 2D and SVG.
 */
export const CANVAS_STICKERS: CanvasStickerSpec[] = [
  {
    id: 'goal',
    label: STICKER_MARKERS[0]?.label || 'Goal',
    category: 'Focus',
    accent: '#e11d48',
    bg: '#ffe4e6',
    kind: 'icon',
    iconId: 'target',
  },
  {
    id: 'insight',
    label: STICKER_MARKERS[2]?.label || 'Insight',
    category: 'Focus',
    accent: '#d97706',
    bg: '#fef3c7',
    kind: 'icon',
    iconId: 'bulb',
  },
  {
    id: 'important',
    label: STICKER_MARKERS[12]?.label || 'Important',
    category: 'Focus',
    accent: '#ca8a04',
    bg: '#fef9c3',
    kind: 'icon',
    iconId: 'star',
  },
  {
    id: 'approved',
    label: STICKER_MARKERS[4]?.label || 'Approved',
    category: 'Status',
    accent: '#059669',
    bg: '#d1fae5',
    kind: 'icon',
    iconId: 'check',
  },
  {
    id: 'hot',
    label: STICKER_MARKERS[3]?.label || 'Hot',
    category: 'Status',
    accent: '#ea580c',
    bg: '#ffedd5',
    kind: 'icon',
    iconId: 'flame',
  },
  {
    id: 'waiting',
    label: STICKER_MARKERS[5]?.label || 'Waiting',
    category: 'Status',
    accent: '#0284c7',
    bg: '#e0f2fe',
    kind: 'icon',
    iconId: 'clock',
  },
  {
    id: 'risk',
    label: STICKER_MARKERS[6]?.label || 'Warning',
    category: 'Status',
    accent: '#dc2626',
    bg: '#fee2e2',
    kind: 'icon',
    iconId: 'alert',
  },
  {
    id: 'imp_hi',
    label: 'ज़रूरी / IMP',
    category: 'Study HI/EN',
    accent: '#b91c1c',
    bg: '#fee2e2',
    kind: 'stamp',
    iconId: 'star',
    shortText: 'ज़रूरी • IMP',
  },
  {
    id: 'revision_hi',
    label: 'दोहराव / Revise',
    category: 'Study HI/EN',
    accent: '#4f46e5',
    bg: '#e0e7ff',
    kind: 'stamp',
    iconId: 'book',
    shortText: 'दोहराव • REV',
  },
  {
    id: 'doubt_hi',
    label: 'संदेह / Doubt',
    category: 'Study HI/EN',
    accent: '#d97706',
    bg: '#fef3c7',
    kind: 'stamp',
    iconId: 'alert',
    shortText: 'संदेह • ?',
  },
  {
    id: 'done_hi',
    label: 'पूर्ण / Done',
    category: 'Study HI/EN',
    accent: '#059669',
    bg: '#d1fae5',
    kind: 'stamp',
    iconId: 'check',
    shortText: 'पूर्ण • ✓',
  },
  {
    id: 'exam_tip',
    label: 'Exam Tip',
    category: 'Study HI/EN',
    accent: '#7c3aed',
    bg: '#ede9fe',
    kind: 'badge',
    iconId: 'award',
    shortText: 'EXAM TIP',
  },
  {
    id: 'formula_badge',
    label: 'Formula',
    category: 'Study HI/EN',
    accent: '#0f766e',
    bg: '#ccfbf1',
    kind: 'badge',
    iconId: 'bolt',
    shortText: 'FORMULA',
  },
  {
    id: 'security',
    label: STICKER_MARKERS[8]?.label || 'Shield',
    category: 'Plan',
    accent: '#0284c7',
    bg: '#e0f2fe',
    kind: 'icon',
    iconId: 'shield',
  },
  {
    id: 'schedule',
    label: STICKER_MARKERS[10]?.label || 'Schedule',
    category: 'Plan',
    accent: '#4f46e5',
    bg: '#e0e7ff',
    kind: 'icon',
    iconId: 'calendar',
  },
  {
    id: 'favorite',
    label: STICKER_MARKERS[13]?.label || 'Favorite',
    category: 'Plan',
    accent: '#db2777',
    bg: '#fce7f3',
    kind: 'icon',
    iconId: 'heart',
  },
  {
    id: 'sparkle_note',
    label: 'Highlight',
    category: 'Shapes',
    accent: '#9333ea',
    bg: '#f3e8ff',
    kind: 'icon',
    iconId: 'sparkle',
  },
  {
    id: 'bookmark_pin',
    label: 'Bookmark',
    category: 'Shapes',
    accent: '#0d9488',
    bg: '#ccfbf1',
    kind: 'icon',
    iconId: 'bookmark',
  },
];

export function findStickerSpec(stickerId?: string): CanvasStickerSpec {
  return (
    CANVAS_STICKERS.find((s) => s.id === stickerId) ?? CANVAS_STICKERS[0]
  );
}

function drawStickerVectorGlyph(
  ctx: CanvasRenderingContext2D,
  iconId: CanvasStickerSpec['iconId'],
  cx: number,
  cy: number,
  r: number,
  accent: string
) {
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;
  ctx.lineWidth = Math.max(1.8, r * 0.14);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (iconId) {
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? r * 0.72 : r * 0.34;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.globalAlpha = 0.2;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      break;
    }
    case 'check': {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
      ctx.globalAlpha = 0.16;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.28, cy + r * 0.02);
      ctx.lineTo(cx - r * 0.05, cy + r * 0.26);
      ctx.lineTo(cx + r * 0.34, cy - r * 0.24);
      ctx.stroke();
      break;
    }
    case 'target': {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'bulb': {
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.12, r * 0.42, Math.PI * 0.8, Math.PI * 0.2, false);
      ctx.lineTo(cx + r * 0.2, cy + r * 0.38);
      ctx.lineTo(cx - r * 0.2, cy + r * 0.38);
      ctx.closePath();
      ctx.globalAlpha = 0.2;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.16, cy + r * 0.54);
      ctx.lineTo(cx + r * 0.16, cy + r * 0.54);
      ctx.stroke();
      break;
    }
    case 'flame': {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.72);
      ctx.quadraticCurveTo(cx + r * 0.58, cy - r * 0.15, cx + r * 0.42, cy + r * 0.38);
      ctx.quadraticCurveTo(cx, cy + r * 0.76, cx - r * 0.42, cy + r * 0.38);
      ctx.quadraticCurveTo(cx - r * 0.58, cy - r * 0.08, cx, cy - r * 0.72);
      ctx.globalAlpha = 0.22;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      break;
    }
    case 'clock': {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.64, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.36);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + r * 0.28, cy + r * 0.14);
      ctx.stroke();
      break;
    }
    case 'alert': {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.66);
      ctx.lineTo(cx + r * 0.64, cy + r * 0.54);
      ctx.lineTo(cx - r * 0.64, cy + r * 0.54);
      ctx.closePath();
      ctx.globalAlpha = 0.18;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.22);
      ctx.lineTo(cx, cy + r * 0.14);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + r * 0.34, r * 0.06, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'heart': {
      ctx.beginPath();
      ctx.moveTo(cx, cy + r * 0.52);
      ctx.bezierCurveTo(cx - r * 0.8, cy + r * 0.06, cx - r * 0.68, cy - r * 0.62, cx, cy - r * 0.18);
      ctx.bezierCurveTo(cx + r * 0.68, cy - r * 0.62, cx + r * 0.8, cy + r * 0.06, cx, cy + r * 0.52);
      ctx.globalAlpha = 0.24;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      break;
    }
    case 'bookmark': {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.38, cy - r * 0.62);
      ctx.lineTo(cx + r * 0.38, cy - r * 0.62);
      ctx.lineTo(cx + r * 0.38, cy + r * 0.62);
      ctx.lineTo(cx, cy + r * 0.26);
      ctx.lineTo(cx - r * 0.38, cy + r * 0.62);
      ctx.closePath();
      ctx.globalAlpha = 0.2;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      break;
    }
    case 'bolt': {
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.12, cy - r * 0.68);
      ctx.lineTo(cx - r * 0.34, cy + r * 0.06);
      ctx.lineTo(cx + r * 0.04, cy + r * 0.06);
      ctx.lineTo(cx - r * 0.14, cy + r * 0.68);
      ctx.lineTo(cx + r * 0.34, cy - r * 0.08);
      ctx.lineTo(cx - r * 0.02, cy - r * 0.08);
      ctx.closePath();
      ctx.globalAlpha = 0.24;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      break;
    }
    case 'shield': {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.66);
      ctx.lineTo(cx + r * 0.54, cy - r * 0.42);
      ctx.quadraticCurveTo(cx + r * 0.52, cy + r * 0.36, cx, cy + r * 0.68);
      ctx.quadraticCurveTo(cx - r * 0.52, cy + r * 0.36, cx - r * 0.54, cy - r * 0.42);
      ctx.closePath();
      ctx.globalAlpha = 0.2;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      break;
    }
    case 'calendar': {
      ctx.strokeRect(cx - r * 0.54, cy - r * 0.44, r * 1.08, r * 0.96);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.54, cy - r * 0.14);
      ctx.lineTo(cx + r * 0.54, cy - r * 0.14);
      ctx.moveTo(cx - r * 0.24, cy - r * 0.62);
      ctx.lineTo(cx - r * 0.24, cy - r * 0.34);
      ctx.moveTo(cx + r * 0.24, cy - r * 0.62);
      ctx.lineTo(cx + r * 0.24, cy - r * 0.34);
      ctx.stroke();
      break;
    }
    case 'sparkle': {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.72);
      ctx.quadraticCurveTo(cx + r * 0.12, cy - r * 0.12, cx + r * 0.72, cy);
      ctx.quadraticCurveTo(cx + r * 0.12, cy + r * 0.12, cx, cy + r * 0.72);
      ctx.quadraticCurveTo(cx - r * 0.12, cy + r * 0.12, cx - r * 0.72, cy);
      ctx.quadraticCurveTo(cx - r * 0.12, cy - r * 0.12, cx, cy - r * 0.72);
      ctx.globalAlpha = 0.24;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      break;
    }
    default: {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
      ctx.globalAlpha = 0.18;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

export function drawStickerElement(
  ctx: CanvasRenderingContext2D,
  el: ExcaliElement,
  b: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number }
) {
  const spec = findStickerSpec(el.stickerId);
  const accent =
    el.strokeColor && el.strokeColor !== '#1e1e1e' && el.strokeColor !== 'transparent'
      ? el.strokeColor
      : spec.accent;
  const bg =
    el.backgroundColor && el.backgroundColor !== 'transparent'
      ? el.backgroundColor
      : spec.bg;

  ctx.save();
  const radius = Math.min(18, Math.min(b.w, b.h) * 0.22);
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, radius);
  ctx.fillStyle = bg;
  ctx.fill();

  if (spec.kind === 'stamp') {
    ctx.setLineDash([5, 3]);
    ctx.lineWidth = Math.max(2, el.strokeWidth || 2);
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.setLineDash([]);
    const label = el.text || spec.shortText || spec.label;
    ctx.fillStyle = accent;
    ctx.font = `700 ${Math.max(11, Math.min(20, b.h * 0.34))}px "DM Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, Math.max(20, b.w - 14));
  } else if (spec.kind === 'badge') {
    ctx.lineWidth = Math.max(1.8, el.strokeWidth || 1.8);
    ctx.strokeStyle = accent;
    ctx.stroke();
    const iconSize = Math.min(16, b.h * 0.32);
    drawStickerVectorGlyph(
      ctx,
      spec.iconId,
      b.minX + iconSize + 10,
      (b.minY + b.maxY) / 2,
      iconSize,
      accent
    );
    const label = el.text || spec.shortText || spec.label;
    ctx.fillStyle = accent;
    ctx.font = `700 ${Math.max(11, Math.min(18, b.h * 0.34))}px "DM Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      label,
      b.minX + iconSize * 2 + 16,
      (b.minY + b.maxY) / 2,
      Math.max(20, b.w - iconSize * 2 - 22)
    );
  } else {
    ctx.lineWidth = Math.max(1.6, el.strokeWidth || 1.6);
    ctx.strokeStyle = accent;
    ctx.stroke();
    const minSide = Math.min(b.w, b.h);
    const label = el.text ?? spec.label;
    const iconCy = label ? b.minY + b.h * 0.42 : (b.minY + b.maxY) / 2;
    drawStickerVectorGlyph(
      ctx,
      spec.iconId,
      (b.minX + b.maxX) / 2,
      iconCy,
      minSide * 0.32,
      accent
    );
    if (label) {
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.max(10, Math.min(14, b.h * 0.19))}px "DM Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, (b.minX + b.maxX) / 2, b.maxY - Math.max(11, b.h * 0.18), b.w - 10);
    }
  }
  ctx.restore();
}
