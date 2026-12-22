import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClockCard } from '../../components/clock/ClockCard';
import { Sidebar } from '../../components/Sidebar';
import {
  CARD_HEIGHT,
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

describe('ClockCard geometry, typography, equal-arc ticks & hand clearance', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('enforces 400x170 card, radius 22, 1px #C9CFDD border, no min-height/margins, and symmetric 20px top/bottom balance', () => {
    const golden = new Date(2026, 11, 21, 23, 51, 53);
    act(() => {
      root.render(<ClockCard now={golden} />);
    });

    const wrapper = container.querySelector('[data-testid="clock-card-wrapper"]') as HTMLElement;
    const svg = container.querySelector('[data-testid="clock-card-svg"]') as SVGSVGElement;
    const bg = container.querySelector('[data-testid="clock-card-bg"]') as SVGRectElement;

    expect(wrapper.className).not.toMatch(/\bmin-h-/);
    expect(wrapper.className).not.toMatch(/\bm[xytrbl]?-/);
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${CARD_WIDTH} ${CARD_HEIGHT}`);
    expect(svg.getAttribute('class')).toContain('aspect-[400/170]');
    expect(svg.getAttribute('class')).not.toMatch(/\bmin-h-/);

    expect(bg.getAttribute('rx')).toBe(String(CARD_RADIUS));
    expect(bg.getAttribute('fill')).toBe(CLOCK_COLORS.CARD_BG);
    expect(bg.getAttribute('stroke')).toBe(CLOCK_COLORS.CARD_BORDER);
    expect(bg.getAttribute('stroke-width')).toBe('1');

    // Vertical symmetry: 20 px top space and 20 px bottom space within ±1
    const topSpace = DIGITAL_LAYOUT.topY;
    const bottomSpace = CARD_HEIGHT - WEEK_STRIP_LAYOUT.bottomY;
    expect(topSpace).toBe(20);
    expect(bottomSpace).toBe(20);
    expect(Math.abs(topSpace - bottomSpace)).toBeLessThanOrEqual(1);
  });

  it('draws a 145x145 superellipse squircle at (85, 85) with >= 96 points, 60 equal-arc ticks (<1% variance), and 12 aligned numerals', () => {
    const golden = new Date(2026, 11, 21, 23, 51, 53);
    act(() => {
      root.render(<ClockCard now={golden} />);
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

    // Every point in the squircle path sits on |x - 85|^4 + |y - 85|^4 = 72.5^4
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
    const tickEls = container.querySelectorAll('[data-testid="clock-ticks"] line');
    expect(tickEls).toHaveLength(60);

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

  it('computes exact hand polygons, angles (12:00:00, 03:00:00, 06:00:00, 09:00:00, 11:51:53), and keeps >= 2px clearance to every tick', () => {
    const cases: Array<{ h: number; m: number; s: number; expected: [number, number, number] }> = [
      { h: 12, m: 0, s: 0, expected: [0, 0, 0] },
      { h: 3, m: 0, s: 0, expected: [90, 0, 0] },
      { h: 6, m: 0, s: 0, expected: [180, 0, 0] },
      { h: 9, m: 0, s: 0, expected: [270, 0, 0] },
      { h: 11, m: 51, s: 53, expected: [355.94166666666666, 311.3, 318] },
    ];

    for (const c of cases) {
      const angles = computeHandAngles(c.h, c.m, c.s);
      expect(angles.hour).toBeCloseTo(c.expected[0], 6);
      expect(angles.minute).toBeCloseTo(c.expected[1], 6);
      expect(angles.second).toBeCloseTo(c.expected[2], 6);

      act(() => {
        root.render(<ClockCard now={new Date(2026, 11, 21, c.h, c.m, c.s)} />);
      });

      const hourHand = container.querySelector('[data-testid="clock-hand-hour"]') as SVGPolygonElement;
      const minHand = container.querySelector('[data-testid="clock-hand-minute"]') as SVGPolygonElement;
      const secHand = container.querySelector('[data-testid="clock-hand-second"]') as SVGLineElement;
      const capOuter = container.querySelector('[data-testid="clock-center-cap-outer"]') as SVGCircleElement;
      const capInner = container.querySelector('[data-testid="clock-center-cap-inner"]') as SVGCircleElement;

      expect(hourHand.getAttribute('points')).toBe(HOUR_HAND_POINTS_STR);
      expect(minHand.getAttribute('points')).toBe(MINUTE_HAND_POINTS_STR);
      expect(secHand.getAttribute('x1')).toBe(String(SECOND_HAND_SPEC.x1));
      expect(secHand.getAttribute('y1')).toBe(String(SECOND_HAND_SPEC.y1));
      expect(secHand.getAttribute('x2')).toBe(String(SECOND_HAND_SPEC.x2));
      expect(secHand.getAttribute('y2')).toBe(String(SECOND_HAND_SPEC.y2));
      expect(secHand.getAttribute('stroke-width')).toBe(String(SECOND_HAND_SPEC.width));
      expect(capOuter.getAttribute('r')).toBe(String(CENTER_CAP_SPEC.outerRadius));
      expect(capInner.getAttribute('r')).toBe(String(CENTER_CAP_SPEC.innerRadius));

      // Verify >= 2px clearance between every hand edge/segment and every tick segment
      const handSegments: Array<[number, number, number, number]> = [];
      const hPts = HOUR_HAND_POLYGON.map(([x, y]) => rotatePoint(x, y, angles.hour));
      for (let i = 0; i < hPts.length; i++) {
        const a = hPts[i];
        const b = hPts[(i + 1) % hPts.length];
        handSegments.push([a[0], a[1], b[0], b[1]]);
      }
      const mPts = MINUTE_HAND_POLYGON.map(([x, y]) => rotatePoint(x, y, angles.minute));
      for (let i = 0; i < mPts.length; i++) {
        const a = mPts[i];
        const b = mPts[(i + 1) % mPts.length];
        handSegments.push([a[0], a[1], b[0], b[1]]);
      }
      const [sx1, sy1] = rotatePoint(SECOND_HAND_SPEC.x1, SECOND_HAND_SPEC.y1, angles.second);
      const [sx2, sy2] = rotatePoint(SECOND_HAND_SPEC.x2, SECOND_HAND_SPEC.y2, angles.second);
      handSegments.push([sx1, sy1, sx2, sy2]);

      for (const tick of CLOCK_TICKS) {
        for (const [hx1, hy1, hx2, hy2] of handSegments) {
          const dist = segmentToSegmentDist(hx1, hy1, hx2, hy2, tick.x1, tick.y1, tick.x2, tick.y2);
          expect(dist).toBeGreaterThanOrEqual(1.99);
        }
      }
    }
  });

  it('renders golden 11:51:53 PM digital block, divider, pill, date row, and zero ghost digits', () => {
    const golden = new Date(2026, 11, 21, 23, 51, 53);
    act(() => {
      root.render(<ClockCard now={golden} />);
    });

    const vDiv = container.querySelector('[data-testid="clock-vertical-divider"]') as SVGLineElement;
    expect(vDiv.getAttribute('x1')).toBe(String(VERTICAL_DIVIDER_SPEC.x));
    expect(vDiv.getAttribute('y1')).toBe(String(VERTICAL_DIVIDER_SPEC.y1));
    expect(vDiv.getAttribute('y2')).toBe(String(VERTICAL_DIVIDER_SPEC.y2));
    expect(vDiv.getAttribute('stroke')).toBe(CLOCK_COLORS.DIVIDER);

    const hours = container.querySelector('[data-testid="clock-hours"]') as SVGTextElement;
    const mins = container.querySelector('[data-testid="clock-minutes"]') as SVGTextElement;
    const secs = container.querySelector('[data-testid="clock-seconds"]') as SVGTextElement;
    const pillRect = container.querySelector('[data-testid="clock-period-pill"] rect') as SVGRectElement;
    const pillText = container.querySelector('[data-testid="clock-period-text"]') as SVGTextElement;

    expect(hours.textContent).toBe('11');
    expect(hours.getAttribute('x')).toBe(String(DIGITAL_LAYOUT.hoursX));
    expect(hours.getAttribute('y')).toBe(String(DIGITAL_LAYOUT.baselineY));
    expect(hours.getAttribute('font-size')).toBe(String(DIGITAL_LAYOUT.fontSize));
    expect(hours.getAttribute('textLength')).toBe(String(DIGITAL_LAYOUT.hoursWidth));
    expect(hours.getAttribute('lengthAdjust')).toBe('spacingAndGlyphs');
    expect(hours.getAttribute('font-family')).toBe(DIGIT_FONT_FAMILY);
    expect(hours.getAttribute('fill')).toBe(CLOCK_COLORS.RED);

    expect(mins.textContent).toBe('51');
    expect(mins.getAttribute('x')).toBe(String(DIGITAL_LAYOUT.minutesX));
    expect(mins.getAttribute('y')).toBe(String(DIGITAL_LAYOUT.baselineY));
    expect(mins.getAttribute('textLength')).toBe(String(DIGITAL_LAYOUT.minutesWidth));
    expect(mins.getAttribute('fill')).toBe(CLOCK_COLORS.NAVY);

    expect(secs.textContent).toBe('53');
    expect(secs.getAttribute('x')).toBe(String(DIGITAL_LAYOUT.secondsX));
    expect(secs.getAttribute('y')).toBe(String(DIGITAL_LAYOUT.secondsBaselineY));
    expect(secs.getAttribute('font-size')).toBe(String(DIGITAL_LAYOUT.secondsFontSize));
    expect(secs.getAttribute('textLength')).toBe(String(DIGITAL_LAYOUT.secondsWidth));
    expect(secs.getAttribute('fill')).toBe(CLOCK_COLORS.GREEN);

    expect(pillRect.getAttribute('x')).toBe(String(DIGITAL_LAYOUT.pillX));
    expect(pillRect.getAttribute('y')).toBe(String(DIGITAL_LAYOUT.pillY));
    expect(pillRect.getAttribute('width')).toBe(String(DIGITAL_LAYOUT.pillWidth));
    expect(pillRect.getAttribute('height')).toBe(String(DIGITAL_LAYOUT.pillHeight));
    expect(pillRect.getAttribute('fill')).toBe(CLOCK_COLORS.GREEN_TINT);
    expect(pillRect.getAttribute('stroke')).toBe(CLOCK_COLORS.GREEN_BORDER);
    expect(pillText.textContent).toBe('PM');
    expect(pillText.getAttribute('fill')).toBe(CLOCK_COLORS.GREEN);

    const dateDivider = container.querySelector('[data-testid="clock-date-divider"]') as SVGLineElement;
    expect(dateDivider.getAttribute('y1')).toBe(String(DATE_ROW_LAYOUT.dividerY));
    expect(dateDivider.getAttribute('x1')).toBe(String(DATE_ROW_LAYOUT.x1));
    expect(dateDivider.getAttribute('x2')).toBe(String(DATE_ROW_LAYOUT.x2));

    const dateText = container.querySelector('[data-testid="clock-date"]') as SVGTextElement;
    expect(dateText.getAttribute('y')).toBe(String(DATE_ROW_LAYOUT.baselineY));
    expect(dateText.getAttribute('textLength')).toBe(String(DATE_ROW_LAYOUT.textLength));
    expect(dateText.textContent).toBe('MON 21 DECEMBER 2026');
    expect(container.querySelector('[data-testid="clock-date-weekday"]')?.getAttribute('fill')).toBe(CLOCK_COLORS.RED);
    expect(container.querySelector('[data-testid="clock-date-daymonth"]')?.getAttribute('fill')).toBe(CLOCK_COLORS.NAVY);
    expect(container.querySelector('[data-testid="clock-date-year"]')?.getAttribute('fill')).toBe(CLOCK_COLORS.GREEN);

    // No ghost or unlit elements anywhere in the digital block
    const digital = container.querySelector('[data-testid="clock-digital-block"]')!;
    const ghostEls = Array.from(digital.querySelectorAll('*')).filter((el) => {
      const opacity = el.getAttribute('opacity') ?? el.getAttribute('fill-opacity');
      return (opacity !== null && Number(opacity) < 1) || el.textContent === '88';
    });
    expect(ghostEls).toEqual([]);
  });
});

describe('ClockCard Hotfix N+9 Sunday-first week strip with frozen fake timers', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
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

  it('uses WEEK_START = 0 (Sunday-first), exact N+8 positions, RED-TINT Sunday & GREEN Today for Mon 2026-12-21', () => {
    expect(WEEK_START).toBe(0);
    vi.setSystemTime(new Date(2026, 11, 21, 11, 51, 53));

    act(() => {
      root.render(<ClockCard />);
    });

    const cols = readStrip();
    expect(cols.map((c) => c.cx)).toEqual([...WEEK_STRIP_LAYOUT.columnsX]);
    expect(cols.map((c) => c.letter)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S']);
    expect(cols.map((c) => c.day)).toEqual([20, 21, 22, 23, 24, 25, 26]);
    expect(cols.every((c) => c.cy === WEEK_STRIP_LAYOUT.chipY && c.r === WEEK_STRIP_LAYOUT.chipRadius)).toBe(true);
    expect(cols.every((c) => c.letterY === WEEK_STRIP_LAYOUT.letterY)).toBe(true);

    // Sunday (0): RED-TINT chip + RED number + RED letter
    expect(cols[0].letterFill).toBe(CLOCK_COLORS.RED);
    expect(cols[0].chipFill).toBe(CLOCK_COLORS.RED_TINT);
    expect(cols[0].dayFill).toBe(CLOCK_COLORS.RED);

    // Monday / Today (1): GREEN solid chip + white number + GREEN letter
    expect(cols[1].letterFill).toBe(CLOCK_COLORS.GREEN);
    expect(cols[1].chipFill).toBe(CLOCK_COLORS.GREEN);
    expect(cols[1].dayFill).toBe('#FFFFFF');

    // Tue..Sat (2..6): CHIP fill + NAVY number + SLATE letter (Saturday is NOT green!)
    for (let i = 2; i <= 6; i++) {
      expect(cols[i].letterFill).toBe(CLOCK_COLORS.SLATE);
      expect(cols[i].chipFill).toBe(CLOCK_COLORS.CHIP);
      expect(cols[i].dayFill).toBe(CLOCK_COLORS.NAVY);
    }

    // Exactly ONE green-filled chip, NO red-filled chip
    expect(cols.filter((c) => c.chipFill === CLOCK_COLORS.GREEN)).toHaveLength(1);
    expect(cols.filter((c) => c.chipFill === CLOCK_COLORS.RED)).toHaveLength(0);
  });

  it('gives Today priority over Sunday on Sun 2026-12-20, and highlights Sat on Sat 2026-12-26', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 9, 0, 0));
    act(() => {
      root.render(<ClockCard />);
    });
    let cols = readStrip();
    expect(cols.map((c) => c.day)).toEqual([20, 21, 22, 23, 24, 25, 26]);
    expect(cols[0].chipFill).toBe(CLOCK_COLORS.GREEN);
    expect(cols[0].dayFill).toBe('#FFFFFF');
    expect(cols[0].letterFill).toBe(CLOCK_COLORS.GREEN);
    expect(cols.filter((c) => c.chipFill === CLOCK_COLORS.GREEN)).toHaveLength(1);
    expect(cols.filter((c) => c.chipFill === CLOCK_COLORS.RED)).toHaveLength(0);

    vi.setSystemTime(new Date(2026, 11, 26, 14, 15, 0));
    act(() => {
      root.render(<ClockCard key="sat" />);
    });
    cols = readStrip();
    expect(cols.map((c) => c.day)).toEqual([20, 21, 22, 23, 24, 25, 26]);
    expect(cols[6].chipFill).toBe(CLOCK_COLORS.GREEN);
    expect(cols[6].letterFill).toBe(CLOCK_COLORS.GREEN);
    expect(cols[0].chipFill).toBe(CLOCK_COLORS.RED_TINT);
  });

  it('handles year boundary (2027-01-01) and leap/month rollovers (2024-02-29, 2026-02-28)', () => {
    vi.setSystemTime(new Date(2027, 0, 1, 10, 0, 0));
    act(() => {
      root.render(<ClockCard />);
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
    expect(cols[5].chipFill).toBe(CLOCK_COLORS.GREEN);

    vi.setSystemTime(new Date(2024, 1, 29, 10, 0, 0));
    act(() => {
      root.render(<ClockCard key="leap" />);
    });
    cols = readStrip();
    expect(cols.map((c) => c.iso)).toEqual([
      '2024-02-25',
      '2024-02-26',
      '2024-02-27',
      '2024-02-28',
      '2024-02-29',
      '2024-03-01',
      '2024-03-02',
    ]);
    expect(cols[4].chipFill).toBe(CLOCK_COLORS.GREEN);

    vi.setSystemTime(new Date(2026, 1, 28, 10, 0, 0));
    act(() => {
      root.render(<ClockCard key="feb28" />);
    });
    cols = readStrip();
    expect(cols.map((c) => c.iso)).toEqual([
      '2026-02-22',
      '2026-02-23',
      '2026-02-24',
      '2026-02-25',
      '2026-02-26',
      '2026-02-27',
      '2026-02-28',
    ]);
    expect(cols[6].chipFill).toBe(CLOCK_COLORS.GREEN);
  });

  it('updates at local midnight (23:59:59 + 2s) including Saturday->Sunday week shift and cleans up timers on unmount', () => {
    vi.setSystemTime(new Date(2026, 11, 21, 23, 59, 59));
    act(() => {
      root.render(<ClockCard />);
    });

    expect(readStrip()[1].chipFill).toBe(CLOCK_COLORS.GREEN);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    let cols = readStrip();
    expect(cols[1].chipFill).toBe(CLOCK_COLORS.CHIP);
    expect(cols[2].chipFill).toBe(CLOCK_COLORS.GREEN);

    // Saturday-to-Sunday rollover shifts the entire week
    vi.setSystemTime(new Date(2026, 11, 26, 23, 59, 59));
    act(() => {
      root.render(<ClockCard key="sat-midnight" />);
    });
    expect(readStrip().map((c) => c.day)).toEqual([20, 21, 22, 23, 24, 25, 26]);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    cols = readStrip();
    expect(cols.map((c) => c.day)).toEqual([27, 28, 29, 30, 31, 1, 2]);
    expect(cols[0].chipFill).toBe(CLOCK_COLORS.GREEN);
    expect(cols[0].letterFill).toBe(CLOCK_COLORS.GREEN);

    // Unmount leaves zero active clock timers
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
