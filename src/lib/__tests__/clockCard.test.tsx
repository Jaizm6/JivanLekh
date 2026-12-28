import React, { act } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClockCard } from '../../components/clock/ClockCard';
import { Sidebar } from '../../components/Sidebar';
import {
  CARD_HEIGHT,
  CARD_PADDING_Y,
  CARD_RADIUS,
  CARD_WIDTH,
  CENTER_CAP_SPEC,
  CLOCK_CENTER_X,
  CLOCK_CENTER_Y,
  CLOCK_COLORS,
  CLOCK_NUMERALS,
  CLOCK_TICKS,
  DATE_ROW_LAYOUT,
  DIGITAL_LAYOUT,
  DIGIT_FONT_FAMILY,
  HORIZONTAL_DIVIDER_SPEC,
  HOUR_HAND_POLYGON,
  HOUR_HAND_POINTS_STR,
  MINUTE_HAND_POLYGON,
  MINUTE_HAND_POINTS_STR,
  NUMERAL_CURVE_HALF,
  NUMERAL_FONT_SIZE,
  NUMERAL_FONT_WEIGHT,
  SECOND_HAND_SPEC,
  SQUIRCLE_EXPONENT,
  SQUIRCLE_HALF,
  SQUIRCLE_PATH_D,
  SQUIRCLE_POINTS,
  SQUIRCLE_RIM_WIDTH,
  SQUIRCLE_SIZE,
  TICK_COUNT,
  TICK_CURVE_HALF,
  TICK_HOUR_LENGTH,
  TICK_HOUR_WIDTH,
  TICK_MINUTE_LENGTH,
  TICK_MINUTE_WIDTH,
  TICK_TWELVE_LENGTH,
  TICK_TWELVE_WIDTH,
  VERTICAL_DIVIDER_SPEC,
  WEEK_START,
  WEEK_STRIP_LAYOUT,
  computeHandAngles,
} from '../../components/clock/clockConstants';

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const cross = (ux: number, uy: number, vx: number, vy: number) => ux * vy - uy * vx;
  const d1 = cross(dx - cx, dy - cy, ax - cx, ay - cy);
  const d2 = cross(dx - cx, dy - cy, bx - cx, by - cy);
  const d3 = cross(bx - ax, by - ay, cx - ax, cy - ay);
  const d4 = cross(bx - ax, by - ay, dx - ax, dy - ay);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function segmentToSegmentDist(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number {
  if (segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
  return Math.min(
    pointToSegmentDist(ax, ay, cx, cy, dx, dy),
    pointToSegmentDist(bx, by, cx, cy, dx, dy),
    pointToSegmentDist(cx, cy, ax, ay, bx, by),
    pointToSegmentDist(dx, dy, ax, ay, bx, by)
  );
}

function rotatePoint(x: number, y: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [
    CLOCK_CENTER_X + x * cos - y * sin,
    CLOCK_CENTER_Y + x * sin + y * cos,
  ];
}

describe('HOTFIX CLOCK CARD FINAL — geometry, tokens, dividers, spacing & self-containment', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('imports only React and clockConstants (zero project imports, no localStorage, no network, no theme/context)', () => {
    const cardSrc = readFileSync(resolve(__dirname, '../../components/clock/ClockCard.tsx'), 'utf8');
    const constSrc = readFileSync(resolve(__dirname, '../../components/clock/clockConstants.ts'), 'utf8');

    const cardImports = Array.from(cardSrc.matchAll(/from\s+['"]([^'"]+)['"]/g)).map((m) => m[1]);
    expect(cardImports.sort()).toEqual(['./clockConstants', 'react']);
    expect(constSrc).not.toMatch(/\bimport\b/);
    for (const src of [cardSrc, constSrc]) {
      expect(src).not.toMatch(/localStorage|sessionStorage|fetch\(|XMLHttpRequest|useContext|matchMedia|toLocale/);
    }
  });

  it('enforces exact colour tokens', () => {
    expect(CLOCK_COLORS.RED).toBe('#B5122B');
    expect(CLOCK_COLORS.NAVY).toBe('#0F172A');
    expect(CLOCK_COLORS.GREEN).toBe('#0F7A3A');
    expect(CLOCK_COLORS.SLATE).toBe('#64748B');
    expect(CLOCK_COLORS.FACE).toBe('#F7F8FC');
    expect(CLOCK_COLORS.GREEN_TINT).toBe('#E6F6EA');
    expect(CLOCK_COLORS.GREEN_BORDER).toBe('#9FD3AE');
    expect(CLOCK_COLORS.CHIP).toBe('#F1F3F9');
    expect(CLOCK_COLORS.RED_TINT).toBe('#FDE8EB');
    expect(CLOCK_COLORS.DIVIDER).toBe('#D3D8E4');
    expect(CLOCK_COLORS.CARD_BORDER).toBe('#C9CFDD');
    expect(CLOCK_COLORS.CARD_BG).toBe('#FFFFFF');
  });

  it('enforces 400x170 card, radius 22, 1px border, no min-height/margins, 14px top/bottom padding, and spacing balance', () => {
    const sample = new Date(2026, 11, 28, 15, 22, 6);
    act(() => {
      root.render(<ClockCard now={sample} />);
    });

    const wrapper = container.querySelector('[data-testid="clock-card-wrapper"]') as HTMLElement;
    const svg = container.querySelector('[data-testid="clock-card-svg"]') as SVGSVGElement;
    const bg = container.querySelector('[data-testid="clock-card-bg"]') as SVGRectElement;

    expect(wrapper.className).not.toMatch(/\bmin-h-/);
    expect(wrapper.className).not.toMatch(/\bm[xytrbl]?-/);
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${CARD_WIDTH} ${CARD_HEIGHT}`);
    expect(svg.getAttribute('width')).toBe('100%');
    expect(svg.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
    expect(svg.getAttribute('class')).toContain('aspect-[400/170]');
    expect(svg.getAttribute('class')).not.toMatch(/\bmin-h-/);

    expect(bg.getAttribute('rx')).toBe(String(CARD_RADIUS));
    expect(bg.getAttribute('ry')).toBe(String(CARD_RADIUS));
    expect(bg.getAttribute('fill')).toBe('#FFFFFF');
    expect(bg.getAttribute('stroke')).toBe(CLOCK_COLORS.CARD_BORDER);
    expect(bg.getAttribute('stroke-width')).toBe('1');

    // Padding 14 top and 14 bottom within ±1
    const topSpace = DIGITAL_LAYOUT.topY;
    const bottomSpace = CARD_HEIGHT - WEEK_STRIP_LAYOUT.bottomY;
    expect(topSpace).toBe(CARD_PADDING_Y);
    expect(bottomSpace).toBe(CARD_PADDING_Y);
    expect(Math.abs(topSpace - bottomSpace)).toBeLessThanOrEqual(1);

    // Spacing balance: horizontal divider to date cap top vs date baseline to week-strip letter top (~13.5 each, ±1)
    const dateCapTop = DATE_ROW_LAYOUT.baselineY - DATE_ROW_LAYOUT.fontSize * DATE_ROW_LAYOUT.capHeightRatio;
    const gapAboveDate = dateCapTop - HORIZONTAL_DIVIDER_SPEC.y;
    const weekLetterTop = WEEK_STRIP_LAYOUT.letterY - WEEK_STRIP_LAYOUT.letterFontSize * 0.5;
    const gapBelowDate = weekLetterTop - DATE_ROW_LAYOUT.baselineY;
    expect(gapAboveDate).toBeGreaterThanOrEqual(12.5);
    expect(gapAboveDate).toBeLessThanOrEqual(14.5);
    expect(gapBelowDate).toBeGreaterThanOrEqual(12.5);
    expect(gapBelowDate).toBeLessThanOrEqual(14.5);
    expect(Math.abs(gapAboveDate - gapBelowDate)).toBeLessThanOrEqual(1);

    // Analog clock centred on y = 85
    expect(CLOCK_CENTER_Y).toBe(CARD_HEIGHT / 2);
  });

  it('draws a 145x145 squircle at (85, 85) with >= 96 points, 60 equal-arc ticks (<1% variance), and 12 aligned numerals', () => {
    act(() => {
      root.render(<ClockCard now={new Date(2026, 11, 28, 15, 22, 6)} />);
    });

    const squircle = container.querySelector('[data-testid="clock-squircle"]') as SVGPathElement;
    expect(SQUIRCLE_SIZE).toBe(145);
    expect(SQUIRCLE_HALF).toBe(72.5);
    expect(SQUIRCLE_EXPONENT).toBe(4);
    expect(SQUIRCLE_POINTS).toBeGreaterThanOrEqual(96);
    expect(squircle.getAttribute('d')).toBe(SQUIRCLE_PATH_D);
    expect(squircle.getAttribute('d')).toMatch(/Z$/);
    expect(squircle.getAttribute('stroke')).toBe(CLOCK_COLORS.NAVY);
    expect(squircle.getAttribute('stroke-width')).toBe(String(SQUIRCLE_RIM_WIDTH));
    expect(squircle.getAttribute('fill')).toBe(CLOCK_COLORS.FACE);

    const coords = Array.from(SQUIRCLE_PATH_D.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g));
    expect(coords.length).toBeGreaterThanOrEqual(96);
    for (const [, xs, ys] of coords) {
      const dx = Number(xs) - CLOCK_CENTER_X;
      const dy = Number(ys) - CLOCK_CENTER_Y;
      const lhs = Math.pow(Math.abs(dx), 4) + Math.pow(Math.abs(dy), 4);
      const rhs = Math.pow(SQUIRCLE_HALF, 4);
      expect(Math.abs(lhs - rhs) / rhs).toBeLessThan(1e-3);
    }

    // 60 ticks on |x|^4 + |y|^4 = 66^4 with equal arc length within 1%
    expect(CLOCK_TICKS).toHaveLength(TICK_COUNT);
    expect(container.querySelectorAll('[data-testid="clock-ticks"] line')).toHaveLength(60);

    const totalLen =
      CLOCK_TICKS[59].arcLength +
      Math.hypot(CLOCK_TICKS[0].x1 - CLOCK_TICKS[59].x1, CLOCK_TICKS[0].y1 - CLOCK_TICKS[59].y1);
    const expectedStep = totalLen / 60;
    for (let i = 0; i < 60; i++) {
      const cur = CLOCK_TICKS[i];
      const next = CLOCK_TICKS[(i + 1) % 60];
      const arcStep = i < 59 ? next.arcLength - cur.arcLength : totalLen - cur.arcLength;
      expect(Math.abs(arcStep - expectedStep) / expectedStep).toBeLessThan(0.01);

      const dx = cur.x1 - CLOCK_CENTER_X;
      const dy = cur.y1 - CLOCK_CENTER_Y;
      const lhs = Math.pow(Math.abs(dx), 4) + Math.pow(Math.abs(dy), 4);
      expect(Math.abs(lhs - Math.pow(TICK_CURVE_HALF, 4)) / Math.pow(TICK_CURVE_HALF, 4)).toBeLessThan(1e-3);
    }

    const t12 = container.querySelector('[data-testid="clock-tick-12"]') as SVGLineElement;
    expect(t12.getAttribute('stroke')).toBe(CLOCK_COLORS.RED);
    expect(t12.getAttribute('stroke-width')).toBe(String(TICK_TWELVE_WIDTH));
    expect(t12.getAttribute('stroke-linecap')).toBe('round');
    expect(CLOCK_TICKS[0].length).toBe(TICK_TWELVE_LENGTH);

    const t3 = container.querySelector('[data-testid="clock-tick-hour-15"]') as SVGLineElement;
    expect(t3.getAttribute('stroke')).toBe(CLOCK_COLORS.NAVY);
    expect(t3.getAttribute('stroke-width')).toBe(String(TICK_HOUR_WIDTH));
    expect(CLOCK_TICKS[15].length).toBe(TICK_HOUR_LENGTH);

    const tMin = container.querySelector('[data-testid="clock-tick-min-1"]') as SVGLineElement;
    expect(tMin.getAttribute('stroke')).toBe(CLOCK_COLORS.SLATE);
    expect(tMin.getAttribute('stroke-width')).toBe(String(TICK_MINUTE_WIDTH));
    expect(CLOCK_TICKS[1].length).toBe(TICK_MINUTE_LENGTH);

    // Numerals on |x|^4 + |y|^4 = 50^4
    expect(CLOCK_NUMERALS).toHaveLength(12);
    for (const num of CLOCK_NUMERALS) {
      const dx = num.x - CLOCK_CENTER_X;
      const dy = num.y - CLOCK_CENTER_Y;
      const lhs = Math.pow(Math.abs(dx), 4) + Math.pow(Math.abs(dy), 4);
      expect(Math.abs(lhs - Math.pow(NUMERAL_CURVE_HALF, 4)) / Math.pow(NUMERAL_CURVE_HALF, 4)).toBeLessThan(1e-3);

      const el = container.querySelector(`[data-testid="clock-numeral-${num.value}"]`) as SVGTextElement;
      expect(el.textContent).toBe(String(num.value));
      expect(el.getAttribute('font-size')).toBe(String(NUMERAL_FONT_SIZE));
      expect(el.getAttribute('font-weight')).toBe(String(NUMERAL_FONT_WEIGHT));
      expect(el.getAttribute('text-anchor')).toBe('middle');
      expect(el.getAttribute('dominant-baseline')).toBe('central');
      expect(el.getAttribute('fill')).toBe(num.value === 12 ? CLOCK_COLORS.RED : CLOCK_COLORS.NAVY);
    }
  });

  it('checks exact hand polygons, angles (12:00:00, 03:00:00, 06:00:00, 09:00:00, 03:22:06 PM, 11:51:53), and >= 2px tick clearance', () => {
    const cases: Array<{ h: number; m: number; s: number; expected: [number, number, number] }> = [
      { h: 12, m: 0, s: 0, expected: [0, 0, 0] },
      { h: 3, m: 0, s: 0, expected: [90, 0, 0] },
      { h: 6, m: 0, s: 0, expected: [180, 0, 0] },
      { h: 9, m: 0, s: 0, expected: [270, 0, 0] },
      { h: 15, m: 22, s: 6, expected: [101.05, 132.6, 36] },
      { h: 11, m: 51, s: 53, expected: [355.94166666666666, 311.3, 318] },
    ];

    for (const c of cases) {
      const angles = computeHandAngles(c.h, c.m, c.s);
      expect(angles.hour).toBeCloseTo(c.expected[0], 6);
      expect(angles.minute).toBeCloseTo(c.expected[1], 6);
      expect(angles.second).toBeCloseTo(c.expected[2], 6);

      act(() => {
        root.render(<ClockCard now={new Date(2026, 11, 28, c.h, c.m, c.s)} />);
      });

      const hourHand = container.querySelector('[data-testid="clock-hand-hour"]') as SVGPolygonElement;
      const minHand = container.querySelector('[data-testid="clock-hand-minute"]') as SVGPolygonElement;
      const secHand = container.querySelector('[data-testid="clock-hand-second"]') as SVGLineElement;
      const capOuter = container.querySelector('[data-testid="clock-center-cap-outer"]') as SVGCircleElement;
      const capInner = container.querySelector('[data-testid="clock-center-cap-inner"]') as SVGCircleElement;

      expect(hourHand.getAttribute('points')).toBe(HOUR_HAND_POINTS_STR);
      expect(hourHand.getAttribute('fill')).toBe(CLOCK_COLORS.RED);
      expect(hourHand.getAttribute('stroke')).toBe(CLOCK_COLORS.FACE);
      expect(hourHand.getAttribute('stroke-width')).toBe('1');

      expect(minHand.getAttribute('points')).toBe(MINUTE_HAND_POINTS_STR);
      expect(minHand.getAttribute('fill')).toBe(CLOCK_COLORS.NAVY);
      expect(minHand.getAttribute('stroke')).toBe(CLOCK_COLORS.FACE);
      expect(minHand.getAttribute('stroke-width')).toBe('1');

      expect(secHand.getAttribute('x1')).toBe(String(SECOND_HAND_SPEC.x1));
      expect(secHand.getAttribute('y1')).toBe(String(SECOND_HAND_SPEC.y1));
      expect(secHand.getAttribute('x2')).toBe(String(SECOND_HAND_SPEC.x2));
      expect(secHand.getAttribute('y2')).toBe(String(SECOND_HAND_SPEC.y2));
      expect(secHand.getAttribute('stroke')).toBe(CLOCK_COLORS.GREEN);
      expect(secHand.getAttribute('stroke-width')).toBe(String(SECOND_HAND_SPEC.width));
      expect(secHand.getAttribute('stroke-linecap')).toBe('round');

      expect(capOuter.getAttribute('r')).toBe(String(CENTER_CAP_SPEC.outerRadius));
      expect(capOuter.getAttribute('fill')).toBe(CLOCK_COLORS.NAVY);
      expect(capInner.getAttribute('r')).toBe(String(CENTER_CAP_SPEC.innerRadius));
      expect(capInner.getAttribute('fill')).toBe('#FFFFFF');

      const handSegments: Array<[number, number, number, number]> = [];
      const hPts = HOUR_HAND_POLYGON.map(([x, y]) => rotatePoint(x, y, angles.hour));
      for (let i = 0; i < hPts.length; i++) {
        handSegments.push([hPts[i][0], hPts[i][1], hPts[(i + 1) % hPts.length][0], hPts[(i + 1) % hPts.length][1]]);
      }
      const mPts = MINUTE_HAND_POLYGON.map(([x, y]) => rotatePoint(x, y, angles.minute));
      for (let i = 0; i < mPts.length; i++) {
        handSegments.push([mPts[i][0], mPts[i][1], mPts[(i + 1) % mPts.length][0], mPts[(i + 1) % mPts.length][1]]);
      }
      const [sx1, sy1] = rotatePoint(SECOND_HAND_SPEC.x1, SECOND_HAND_SPEC.y1, angles.second);
      const [sx2, sy2] = rotatePoint(SECOND_HAND_SPEC.x2, SECOND_HAND_SPEC.y2, angles.second);
      handSegments.push([sx1, sy1, sx2, sy2]);

      for (const tick of CLOCK_TICKS) {
        for (const [hx1, hy1, hx2, hy2] of handSegments) {
          expect(segmentToSegmentDist(hx1, hy1, hx2, hy2, tick.x1, tick.y1, tick.x2, tick.y2)).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it('checks vertical & solid horizontal dividers (no gradient), digit positions/widths/baselines, AM/PM pill boundary times, date row & zero ghost digits', () => {
    const sample = new Date(2026, 11, 28, 15, 22, 6);
    act(() => {
      root.render(<ClockCard now={sample} />);
    });

    // Dividers
    const vDiv = container.querySelector('[data-testid="clock-vertical-divider"]') as SVGLineElement;
    expect(vDiv.getAttribute('x1')).toBe(String(VERTICAL_DIVIDER_SPEC.x));
    expect(vDiv.getAttribute('x2')).toBe(String(VERTICAL_DIVIDER_SPEC.x));
    expect(vDiv.getAttribute('y1')).toBe('17');
    expect(vDiv.getAttribute('y2')).toBe('153');
    expect(vDiv.getAttribute('stroke-width')).toBe('2');
    expect(vDiv.getAttribute('stroke')).toBe('#D3D8E4');

    const hDiv = container.querySelector('[data-testid="clock-date-divider"]') as SVGLineElement;
    expect(hDiv.getAttribute('x1')).toBe('183.5');
    expect(hDiv.getAttribute('x2')).toBe('381.5');
    expect(hDiv.getAttribute('y1')).toBe('86');
    expect(hDiv.getAttribute('y2')).toBe('86');
    expect(hDiv.getAttribute('stroke-width')).toBe('3');
    expect(hDiv.getAttribute('stroke')).toBe('#D3D8E4');
    expect(hDiv.getAttribute('stroke-linecap')).toBe('round');
    expect(hDiv.getAttribute('stroke')).not.toMatch(/url\(/);
    expect(container.querySelector('linearGradient, radialGradient')).toBeNull();

    // Digital block
    const hours = container.querySelector('[data-testid="clock-hours"]') as SVGTextElement;
    const mins = container.querySelector('[data-testid="clock-minutes"]') as SVGTextElement;
    const secs = container.querySelector('[data-testid="clock-seconds"]') as SVGTextElement;
    const colonTop = container.querySelector('[data-testid="clock-colon-top"]') as SVGCircleElement;
    const colonBot = container.querySelector('[data-testid="clock-colon-bottom"]') as SVGCircleElement;

    expect(hours.textContent).toBe('03');
    expect(hours.getAttribute('x')).toBe('182');
    expect(hours.getAttribute('y')).toBe('74');
    expect(hours.getAttribute('font-size')).toBe('84');
    expect(hours.getAttribute('textLength')).toBe('68');
    expect(hours.getAttribute('lengthAdjust')).toBe('spacingAndGlyphs');
    expect(hours.getAttribute('font-family')).toBe(DIGIT_FONT_FAMILY);
    expect(hours.getAttribute('fill')).toBe(CLOCK_COLORS.RED);

    expect(mins.textContent).toBe('22');
    expect(mins.getAttribute('x')).toBe('270');
    expect(mins.getAttribute('y')).toBe('74');
    expect(mins.getAttribute('font-size')).toBe('84');
    expect(mins.getAttribute('textLength')).toBe('68');
    expect(mins.getAttribute('lengthAdjust')).toBe('spacingAndGlyphs');
    expect(mins.getAttribute('fill')).toBe(CLOCK_COLORS.NAVY);

    expect(secs.textContent).toBe('06');
    expect(secs.getAttribute('x')).toBe('344');
    expect(secs.getAttribute('y')).toBe('74');
    expect(secs.getAttribute('font-size')).toBe('47');
    expect(secs.getAttribute('textLength')).toBe('39');
    expect(secs.getAttribute('lengthAdjust')).toBe('spacingAndGlyphs');
    expect(secs.getAttribute('fill')).toBe(CLOCK_COLORS.GREEN);

    expect(colonTop.getAttribute('cx')).toBe('260');
    expect(colonTop.getAttribute('cy')).toBe('34');
    expect(colonTop.getAttribute('r')).toBe('3.8');
    expect(colonBot.getAttribute('cx')).toBe('260');
    expect(colonBot.getAttribute('cy')).toBe('54');
    expect(colonBot.getAttribute('r')).toBe('3.8');

    // Pill position + AM/PM boundary times (00:00, 11:59, 12:00, 23:59)
    const pillRect = container.querySelector('[data-testid="clock-period-pill"] rect') as SVGRectElement;
    const pillText = container.querySelector('[data-testid="clock-period-text"]') as SVGTextElement;
    expect(pillRect.getAttribute('x')).toBe('344');
    expect(pillRect.getAttribute('y')).toBe('14');
    expect(pillRect.getAttribute('width')).toBe('39');
    expect(pillRect.getAttribute('height')).toBe('19');
    expect(pillRect.getAttribute('rx')).toBe('9.5');
    expect(pillRect.getAttribute('fill')).toBe(CLOCK_COLORS.GREEN_TINT);
    expect(pillRect.getAttribute('stroke')).toBe(CLOCK_COLORS.GREEN_BORDER);
    expect(pillRect.getAttribute('stroke-width')).toBe('1.2');
    expect(pillText.getAttribute('x')).toBe('363.5');
    expect(pillText.getAttribute('y')).toBe('24');
    expect(pillText.getAttribute('font-size')).toBe('11');
    expect(pillText.getAttribute('fill')).toBe(CLOCK_COLORS.GREEN);

    const periodCases: Array<[number, number, string, string]> = [
      [0, 0, '12', 'AM'],
      [11, 59, '11', 'AM'],
      [12, 0, '12', 'PM'],
      [23, 59, '11', 'PM'],
    ];
    for (const [h, m, expectedH, expectedP] of periodCases) {
      act(() => {
        root.render(<ClockCard now={new Date(2026, 11, 28, h, m, 0)} />);
      });
      expect(container.querySelector('[data-testid="clock-hours"]')?.textContent).toBe(expectedH);
      expect(container.querySelector('[data-testid="clock-period-text"]')?.textContent).toBe(expectedP);
    }

    // Date row
    const dateText = container.querySelector('[data-testid="clock-date"]') as SVGTextElement;
    expect(dateText.getAttribute('x')).toBe('182');
    expect(dateText.getAttribute('y')).toBe('111');
    expect(dateText.getAttribute('font-weight')).toBe('800');
    expect(dateText.getAttribute('font-size')).toBe('16');
    expect(dateText.getAttribute('textLength')).toBe('201');
    expect(dateText.getAttribute('lengthAdjust')).toBe('spacing');
    expect(dateText.textContent).toBe('MON 28-12-2026');
    expect(container.querySelector('[data-testid="clock-date-weekday"]')?.getAttribute('fill')).toBe(CLOCK_COLORS.RED);
    expect(container.querySelector('[data-testid="clock-date-daymonth"]')?.getAttribute('fill')).toBe(CLOCK_COLORS.NAVY);
    expect(container.querySelector('[data-testid="clock-date-year"]')?.getAttribute('fill')).toBe(CLOCK_COLORS.GREEN);

    // No ghost or unlit digit elements
    const digital = container.querySelector('[data-testid="clock-digital-block"]')!;
    const ghostEls = Array.from(digital.querySelectorAll('*')).filter((el) => {
      const opacity = el.getAttribute('opacity') ?? el.getAttribute('fill-opacity');
      return (opacity !== null && Number(opacity) < 1) || el.textContent === '88';
    });
    expect(ghostEls).toEqual([]);
  });
});

describe('HOTFIX CLOCK CARD FINAL — Sunday-first week strip, timers, aria-label & Sidebar mount', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  function readStrip() {
    return Array.from({ length: 7 }, (_, i) => {
      const letter = container.querySelector(`[data-testid="clock-week-letter-${i}"]`) as SVGTextElement;
      const chip = container.querySelector(`[data-testid="clock-week-chip-${i}"]`) as SVGCircleElement;
      const day = container.querySelector(`[data-testid="clock-week-day-${i}"]`) as SVGTextElement;
      return {
        cx: Number(chip.getAttribute('cx')),
        cy: Number(chip.getAttribute('cy')),
        r: Number(chip.getAttribute('r')),
        letter: letter.textContent ?? '',
        letterFill: letter.getAttribute('fill') ?? '',
        letterY: Number(letter.getAttribute('y')),
        chipFill: chip.getAttribute('fill') ?? '',
        day: Number(day.textContent),
        dayFill: day.getAttribute('fill') ?? '',
        iso: chip.getAttribute('data-iso') ?? '',
      };
    });
  }

  it('verifies every weekday as today (Sunday=solid RED, non-Sunday=solid GREEN, Saturday not special)', () => {
    expect(WEEK_START).toBe(0);
    // Sun 2026-12-20 .. Sat 2026-12-26
    for (let dow = 0; dow < 7; dow++) {
      act(() => {
        root.render(<ClockCard now={new Date(2026, 11, 20 + dow, 10, 0, 0)} />);
      });
      const cols = readStrip();
      expect(cols.map((c) => c.cx)).toEqual([191, 221.5, 252, 282.5, 313, 343.5, 374]);
      expect(cols.map((c) => c.letter)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S']);
      expect(cols.map((c) => c.day)).toEqual([20, 21, 22, 23, 24, 25, 26]);
      expect(cols.every((c) => c.letterY === 129 && c.cy === 146 && c.r === 10)).toBe(true);

      if (dow === 0) {
        // Sunday when today: RED letter, solid RED chip, white number; zero solid GREEN chips
        expect(cols[0].letterFill).toBe(CLOCK_COLORS.RED);
        expect(cols[0].chipFill).toBe(CLOCK_COLORS.RED);
        expect(cols[0].dayFill).toBe('#FFFFFF');
        expect(cols.filter((c) => c.chipFill === CLOCK_COLORS.GREEN)).toHaveLength(0);
        expect(cols.filter((c) => c.letterFill === CLOCK_COLORS.RED)).toHaveLength(1);
      } else {
        // Non-Sunday today: Sunday = RED letter / RED-TINT / RED num; Today = GREEN letter / solid GREEN / white num
        expect(cols[0].letterFill).toBe(CLOCK_COLORS.RED);
        expect(cols[0].chipFill).toBe(CLOCK_COLORS.RED_TINT);
        expect(cols[0].dayFill).toBe(CLOCK_COLORS.RED);

        expect(cols[dow].letterFill).toBe(CLOCK_COLORS.GREEN);
        expect(cols[dow].chipFill).toBe(CLOCK_COLORS.GREEN);
        expect(cols[dow].dayFill).toBe('#FFFFFF');

        expect(cols.filter((c) => c.chipFill === CLOCK_COLORS.GREEN)).toHaveLength(1);
        expect(cols.filter((c) => c.letterFill === CLOCK_COLORS.RED)).toHaveLength(1);
      }

      // All non-today, non-Sunday days (including Saturday) are SLATE / CHIP / NAVY
      for (let i = 1; i < 7; i++) {
        if (i === dow) continue;
        expect(cols[i].letterFill).toBe(CLOCK_COLORS.SLATE);
        expect(cols[i].chipFill).toBe(CLOCK_COLORS.CHIP);
        expect(cols[i].dayFill).toBe(CLOCK_COLORS.NAVY);
      }
    }
  });

  it('crosses month and year boundary cleanly on 31 Dec 2026 and 01 Jan 2027', () => {
    act(() => {
      root.render(<ClockCard now={new Date(2026, 11, 31, 12, 0, 0)} />);
    });
    let cols = readStrip();
    expect(cols.map((c) => c.iso)).toEqual([
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(cols[4].chipFill).toBe(CLOCK_COLORS.GREEN);

    act(() => {
      root.render(<ClockCard now={new Date(2027, 0, 1, 12, 0, 0)} />);
    });
    cols = readStrip();
    expect(cols[5].chipFill).toBe(CLOCK_COLORS.GREEN);
    expect(cols[0].chipFill).toBe(CLOCK_COLORS.RED_TINT);
  });

  it('updates on second boundary, visibilitychange, focus, midnight rollover, updates aria-label at most once per minute, and clears timers on unmount', () => {
    vi.setSystemTime(new Date(2026, 11, 28, 15, 22, 6, 0));
    act(() => {
      root.render(<ClockCard />);
    });
    const svg = container.querySelector('[data-testid="clock-card-svg"]') as SVGSVGElement;
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('Clock 03:22:06 PM, Monday 28 December 2026');

    // Advancing 1 second updates seconds text, keeps aria-label unchanged within same minute
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelector('[data-testid="clock-seconds"]')?.textContent).toBe('07');
    expect(svg.getAttribute('aria-label')).toBe('Clock 03:22:06 PM, Monday 28 December 2026');

    // Crossing into next minute updates aria-label
    act(() => {
      vi.advanceTimersByTime(53000);
    });
    expect(container.querySelector('[data-testid="clock-minutes"]')?.textContent).toBe('23');
    expect(svg.getAttribute('aria-label')).toBe('Clock 03:23:00 PM, Monday 28 December 2026');

    // Focus & visibilitychange recompute immediately
    vi.setSystemTime(new Date(2026, 11, 28, 23, 59, 59, 0));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(container.querySelector('[data-testid="clock-hours"]')?.textContent).toBe('11');
    expect(readStrip()[1].chipFill).toBe(CLOCK_COLORS.GREEN);

    // Rollover past midnight shifts today chip to Tuesday
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(readStrip()[2].chipFill).toBe(CLOCK_COLORS.GREEN);

    // Hidden clears timer, visible restores & updates immediately
    const origVis = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(vi.getTimerCount()).toBe(0);

    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    vi.setSystemTime(new Date(2026, 11, 29, 8, 5, 0, 0));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(container.querySelector('[data-testid="clock-hours"]')?.textContent).toBe('08');
    if (origVis) Object.defineProperty(document, 'visibilityState', origVis);

    // Unmount leaves zero active timers
    act(() => {
      root.unmount();
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('renders ClockCard in the left Sidebar panel immediately below the JivanLekh logo card', () => {
    act(() => {
      root.render(
        <Sidebar
          isOpen={true}
          onOpen={vi.fn()}
          onClose={vi.fn()}
          activeSection="all_notes"
          selectedNotebookId={null}
          selectedTagName={null}
          selectedColor={null}
          allNotesCount={0}
          favoritesCount={0}
          remindersCount={0}
          notebooks={[]}
          notebookCounts={{}}
          tags={[]}
          tagCounts={{}}
          colorCounts={{}}
          pinnedNotes={[]}
          favoriteNotes={[]}
          activeSyncLabel="Off"
          theme="light"
          onSelectAllNotes={vi.fn()}
          onSelectFavorites={vi.fn()}
          onSelectReminders={vi.fn()}
          onSelectDayNotes={vi.fn()}
          onSelectKnowledgeGraph={vi.fn()}
          onSelectNotebook={vi.fn()}
          onSelectTag={vi.fn()}
          onSelectColor={vi.fn()}
          onOpenPinnedNote={vi.fn()}
          onSelectBin={vi.fn()}
          onOpenNotebooksManager={vi.fn()}
          onOpenTagsManager={vi.fn()}
          onSelectSyncBackup={vi.fn()}
          onSelectSettings={vi.fn()}
          onToggleTheme={vi.fn()}
          workspaces={[
            {
              id: 'ws_1',
              name: 'Personal',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ]}
          activeWorkspaceId="ws_1"
          workspaceNoteCounts={{ ws_1: 0 }}
          onSelectWorkspace={vi.fn()}
          onCreateWorkspace={vi.fn()}
          onRenameWorkspace={vi.fn()}
          onRequestDeleteWorkspace={vi.fn()}
        />
      );
    });

    const sidebar = container.querySelector('[data-drawer-sidebar="true"]') as HTMLElement;
    const logoBtn = sidebar.querySelector('#btn-sidebar-profile') as HTMLElement;
    const logoCard = logoBtn.parentElement as HTMLElement;
    const nextSibling = logoCard.nextElementSibling as HTMLElement;
    expect(nextSibling?.dataset.testid).toBe('clock-card-wrapper');
  });
});
