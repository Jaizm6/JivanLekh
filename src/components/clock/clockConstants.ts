export const CLOCK_COLORS = {
  RED: '#B5122B',
  NAVY: '#0F172A',
  GREEN: '#0F7A3A',
  SLATE: '#64748B',
  FACE: '#F7F8FC',
  GREEN_TINT: '#E6F6EA',
  GREEN_BORDER: '#9FD3AE',
  CHIP: '#F1F3F9',
  RED_TINT: '#FDE8EB',
  DIVIDER: '#D3D8E4',
  CARD_BORDER: '#C9CFDD',
  CARD_BG: '#FFFFFF',
  WHITE: '#FFFFFF',
} as const;

export const CARD_WIDTH = 400;
export const CARD_HEIGHT = 170;
export const CARD_RADIUS = 22;
export const CARD_BORDER_WIDTH = 1;
export const CARD_PADDING_Y = 14;

export const CLOCK_CENTER_X = 85;
export const CLOCK_CENTER_Y = 85;

export const SQUIRCLE_SIZE = 145;
export const SQUIRCLE_HALF = 72.5;
export const SQUIRCLE_EXPONENT = 4;
export const SQUIRCLE_POINTS = 128;
export const SQUIRCLE_RIM_WIDTH = 5;

export const TICK_CURVE_HALF = 66;
export const TICK_COUNT = 60;
export const TICK_MINUTE_LENGTH = 4.5;
export const TICK_MINUTE_WIDTH = 1.1;
export const TICK_HOUR_LENGTH = 8;
export const TICK_HOUR_WIDTH = 2.6;
export const TICK_TWELVE_LENGTH = 8;
export const TICK_TWELVE_WIDTH = 3.4;

export const NUMERAL_CURVE_HALF = 50;
export const NUMERAL_FONT_SIZE = 14;
export const NUMERAL_FONT_WEIGHT = 800;

export const HOUR_HAND_POLYGON: readonly [number, number][] = [
  [-4.5, 13],
  [-9, 0],
  [0, -36],
  [9, 0],
  [4.5, 13],
];

export const MINUTE_HAND_POLYGON: readonly [number, number][] = [
  [-2.4, 15],
  [-4.2, 0],
  [0, -48],
  [4.2, 0],
  [2.4, 15],
];

export const HOUR_HAND_POINTS_STR = HOUR_HAND_POLYGON.map(([x, y]) => `${x},${y}`).join(' ');
export const MINUTE_HAND_POINTS_STR = MINUTE_HAND_POLYGON.map(([x, y]) => `${x},${y}`).join(' ');

export const SECOND_HAND_SPEC = {
  x1: 0,
  y1: 16,
  x2: 0,
  y2: -56,
  width: 2,
} as const;

export const CENTER_CAP_SPEC = {
  outerRadius: 6,
  innerRadius: 2.4,
} as const;

export const VERTICAL_DIVIDER_SPEC = {
  x: 171,
  y1: 17,
  y2: 153,
  width: 2,
} as const;

export const HORIZONTAL_DIVIDER_SPEC = {
  x1: 183.5,
  x2: 381.5,
  y: 86,
  width: 3,
} as const;

export const DIGITAL_SPAN = {
  xStart: 182,
  xEnd: 383,
  width: 201,
} as const;

export const DIGIT_FONT_FAMILY = '"Roboto Condensed", "Arial Narrow", Arial, sans-serif';

export const DIGITAL_LAYOUT = {
  topY: 14,
  baselineY: 74,
  fontSize: 84,
  hoursX: 182,
  hoursWidth: 68,
  minutesX: 270,
  minutesWidth: 68,
  colonX: 260,
  colonY1: 34,
  colonY2: 54,
  colonRadius: 3.8,
  secondsX: 344,
  secondsWidth: 39,
  secondsFontSize: 47,
  secondsBaselineY: 74,
  pillX: 344,
  pillY: 14,
  pillWidth: 39,
  pillHeight: 19,
  pillRadius: 9.5,
  pillStrokeWidth: 1.2,
  pillFontSize: 11,
  pillTextX: 363.5,
  pillTextY: 24,
} as const;

export const DATE_ROW_LAYOUT = {
  dividerY: HORIZONTAL_DIVIDER_SPEC.y,
  x1: 182,
  x2: 383,
  baselineY: 111,
  fontSize: 16,
  fontWeight: 800,
  capHeightRatio: 0.72,
  textLength: 201,
} as const;

/** 0 = Sunday-first week (always). */
export const WEEK_START = 0 as const;

export const WEEK_STRIP_LAYOUT = {
  columnsX: [191, 221.5, 252, 282.5, 313, 343.5, 374] as const,
  letterY: 129,
  letterFontSize: 9,
  chipY: 146,
  chipRadius: 10,
  chipFontSize: 10.5,
  bottomY: 156, // chipY + chipRadius
  weekdayLetters: ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const,
} as const;

const WEEKDAY_SHORT_UPPER = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const WEEKDAY_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;
const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function superellipsePointAtPhi(halfSize: number, phi: number): [number, number] {
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const x = halfSize * Math.sign(s) * Math.sqrt(Math.abs(s));
  const y = -halfSize * Math.sign(c) * Math.sqrt(Math.abs(c));
  return [x, y];
}

function superellipseInwardNormal(dx: number, dy: number): [number, number] {
  const nx = -(dx * dx * dx);
  const ny = -(dy * dy * dy);
  const len = Math.hypot(nx, ny) || 1;
  return [nx / len, ny / len];
}

/** Closed SVG path for |x|^4 + |y|^4 = halfSize^4 centered at (cx, cy). */
export function buildSquirclePath(
  cx = CLOCK_CENTER_X,
  cy = CLOCK_CENTER_Y,
  halfSize = SQUIRCLE_HALF,
  pointCount = SQUIRCLE_POINTS
): string {
  const parts: string[] = [];
  for (let i = 0; i < pointCount; i++) {
    const phi = (i / pointCount) * Math.PI * 2;
    const [dx, dy] = superellipsePointAtPhi(halfSize, phi);
    const cmd = i === 0 ? 'M' : 'L';
    parts.push(`${cmd}${(cx + dx).toFixed(3)},${(cy + dy).toFixed(3)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

export const SQUIRCLE_PATH_D = buildSquirclePath();

/**
 * Sample N points at strictly equal arc-length fractions along |x|^4 + |y|^4 = halfSize^4,
 * starting at 12 o'clock and moving clockwise.
 */
export function sampleEqualArcSuperellipse(
  halfSize: number,
  count: number,
  denseSamples = 12000
): Array<{ dx: number; dy: number; arcLength: number; totalLength: number }> {
  const cumLen = new Float64Array(denseSamples + 1);
  let prev = superellipsePointAtPhi(halfSize, 0);
  for (let i = 1; i <= denseSamples; i++) {
    const phi = (i / denseSamples) * Math.PI * 2;
    const cur = superellipsePointAtPhi(halfSize, phi);
    cumLen[i] = cumLen[i - 1] + Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    prev = cur;
  }
  const totalLength = cumLen[denseSamples];
  const results: Array<{ dx: number; dy: number; arcLength: number; totalLength: number }> = [];

  let cursor = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * totalLength;
    while (cursor < denseSamples - 1 && cumLen[cursor + 1] < target) {
      cursor += 1;
    }
    const segStart = cumLen[cursor];
    const segEnd = cumLen[cursor + 1];
    const span = segEnd - segStart;
    const t = span > 0 ? (target - segStart) / span : 0;
    const phi = ((cursor + t) / denseSamples) * Math.PI * 2;
    const [dx, dy] = superellipsePointAtPhi(halfSize, phi);
    results.push({ dx, dy, arcLength: target, totalLength });
  }

  return results;
}

export interface ClockTickGeometry {
  index: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  width: number;
  color: string;
  isHour: boolean;
  isTwelve: boolean;
  arcLength: number;
}

export const CLOCK_TICKS: readonly ClockTickGeometry[] = (() => {
  const samples = sampleEqualArcSuperellipse(TICK_CURVE_HALF, TICK_COUNT);
  return samples.map((pt, index) => {
    const isTwelve = index === 0;
    const isHour = index % 5 === 0;
    const length = isHour ? TICK_HOUR_LENGTH : TICK_MINUTE_LENGTH;
    const width = isTwelve
      ? TICK_TWELVE_WIDTH
      : isHour
        ? TICK_HOUR_WIDTH
        : TICK_MINUTE_WIDTH;
    const color = isTwelve
      ? CLOCK_COLORS.RED
      : isHour
        ? CLOCK_COLORS.NAVY
        : CLOCK_COLORS.SLATE;
    const [nx, ny] = superellipseInwardNormal(pt.dx, pt.dy);
    const x1 = CLOCK_CENTER_X + pt.dx;
    const y1 = CLOCK_CENTER_Y + pt.dy;
    const x2 = x1 + nx * length;
    const y2 = y1 + ny * length;
    return {
      index,
      x1,
      y1,
      x2,
      y2,
      length,
      width,
      color,
      isHour,
      isTwelve,
      arcLength: pt.arcLength,
    };
  });
})();

export interface ClockNumeralGeometry {
  value: number;
  label: string;
  x: number;
  y: number;
  color: string;
}

export const CLOCK_NUMERALS: readonly ClockNumeralGeometry[] = (() => {
  const samples = sampleEqualArcSuperellipse(NUMERAL_CURVE_HALF, 12);
  return samples.map((pt, k) => {
    const value = k === 0 ? 12 : k;
    return {
      value,
      label: String(value),
      x: CLOCK_CENTER_X + pt.dx,
      y: CLOCK_CENTER_Y + pt.dy,
      color: value === 12 ? CLOCK_COLORS.RED : CLOCK_COLORS.NAVY,
    };
  });
})();

export interface HandAngles {
  hour: number;
  minute: number;
  second: number;
}

export function computeHandAngles(h: number, m: number, s: number): HandAngles {
  return {
    hour: (h % 12) * 30 + m * 0.5 + s * (0.5 / 60),
    minute: m * 6 + s * 0.1,
    second: s * 6,
  };
}

export interface WeekChipItem {
  col: number;
  cx: number;
  letter: string;
  dayNumber: number;
  isoDate: string;
  isToday: boolean;
  isSunday: boolean;
  letterColor: string;
  chipFill: string;
  chipTextColor: string;
}

export interface ClockDisplayData {
  hoursText: string;
  minutesText: string;
  secondsText: string;
  periodText: 'AM' | 'PM';
  weekdayText: string;
  dayMonthText: string;
  yearText: string;
  fullDateText: string;
  ariaDateText: string;
  minuteKey: string;
  handAngles: HandAngles;
  weekChips: readonly WeekChipItem[];
}

export function buildClockDisplayData(now: Date): ClockDisplayData {
  const h24 = now.getHours();
  const m = now.getMinutes();
  const s = now.getSeconds();

  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const hoursText = String(h12).padStart(2, '0');
  const minutesText = String(m).padStart(2, '0');
  const secondsText = String(s).padStart(2, '0');
  const periodText: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';

  const year = now.getFullYear();
  const monthIdx = now.getMonth();
  const day = now.getDate();
  const dow = now.getDay();

  const dd = String(day).padStart(2, '0');
  const mm = String(monthIdx + 1).padStart(2, '0');
  const weekdayText = WEEKDAY_SHORT_UPPER[dow];
  const dayMonthText = `${dd}-${mm}-`;
  const yearText = String(year);
  const fullDateText = `${weekdayText} ${dayMonthText}${yearText}`;
  const ariaDateText = `${WEEKDAY_LONG[dow]} ${day} ${MONTH_LONG[monthIdx]} ${year}`;
  const minuteKey = `${year}-${monthIdx}-${day}-${h24}-${m}`;

  const handAngles = computeHandAngles(h24, m, s);

  const offsetFromWeekStart = (dow - WEEK_START + 7) % 7;
  const weekChips: WeekChipItem[] = WEEK_STRIP_LAYOUT.columnsX.map((cx, col) => {
    const cellDate = new Date(year, monthIdx, day - offsetFromWeekStart + col);
    const cellYear = cellDate.getFullYear();
    const cellMonth = cellDate.getMonth();
    const cellDay = cellDate.getDate();
    const cellDow = cellDate.getDay();

    const isToday =
      cellYear === year && cellMonth === monthIdx && cellDay === day;
    const isSunday = cellDow === 0;

    // Color rules:
    // - Sunday when today: RED letter, solid RED chip, white number
    // - Sunday (not today): RED letter, RED-TINT chip, RED number
    // - Today (not Sunday): GREEN letter, solid GREEN chip, white number
    // - Every other day (including Saturday): SLATE letter, CHIP fill, NAVY number
    const letterColor = isSunday
      ? CLOCK_COLORS.RED
      : isToday
        ? CLOCK_COLORS.GREEN
        : CLOCK_COLORS.SLATE;

    const chipFill = isToday
      ? isSunday
        ? CLOCK_COLORS.RED
        : CLOCK_COLORS.GREEN
      : isSunday
        ? CLOCK_COLORS.RED_TINT
        : CLOCK_COLORS.CHIP;

    const chipTextColor = isToday
      ? CLOCK_COLORS.WHITE
      : isSunday
        ? CLOCK_COLORS.RED
        : CLOCK_COLORS.NAVY;

    const isoDate = `${cellYear}-${String(cellMonth + 1).padStart(2, '0')}-${String(cellDay).padStart(2, '0')}`;

    return {
      col,
      cx,
      letter: WEEK_STRIP_LAYOUT.weekdayLetters[cellDow],
      dayNumber: cellDay,
      isoDate,
      isToday,
      isSunday,
      letterColor,
      chipFill,
      chipTextColor,
    };
  });

  return {
    hoursText,
    minutesText,
    secondsText,
    periodText,
    weekdayText,
    dayMonthText,
    yearText,
    fullDateText,
    ariaDateText,
    minuteKey,
    handAngles,
    weekChips,
  };
}
