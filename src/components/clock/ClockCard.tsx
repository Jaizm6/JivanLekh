import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CARD_BORDER_WIDTH,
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
  HORIZONTAL_DIVIDER_SPEC,
  HOUR_HAND_POINTS_STR,
  MINUTE_HAND_POINTS_STR,
  NUMERAL_FONT_SIZE,
  NUMERAL_FONT_WEIGHT,
  SECOND_HAND_SPEC,
  SQUIRCLE_PATH_D,
  SQUIRCLE_RIM_WIDTH,
  VERTICAL_DIVIDER_SPEC,
  WEEK_STRIP_LAYOUT,
  buildClockDisplayData,
} from './clockConstants';

export interface ClockCardProps {
  /** Optional controlled timestamp for deterministic tests; defaults to live device time. */
  now?: Date;
  className?: string;
}

export const ClockCard = React.memo(function ClockCard({
  now,
  className = '',
}: ClockCardProps) {
  const [liveNow, setLiveNow] = useState<Date>(() => now ?? new Date());

  useEffect(() => {
    if (now) return;

    let timerId: number | null = null;
    let disposed = false;

    const clearTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    };

    const scheduleNextSecond = () => {
      if (disposed || document.visibilityState === 'hidden') return;
      clearTimer();
      const delay = Math.max(10, 1000 - (Date.now() % 1000));
      timerId = window.setTimeout(() => {
        if (disposed) return;
        setLiveNow(new Date());
        scheduleNextSecond();
      }, delay);
    };

    const syncNow = () => {
      setLiveNow(new Date());
      scheduleNextSecond();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        clearTimer();
      } else {
        syncNow();
      }
    };

    const handleFocus = () => {
      syncNow();
    };

    syncNow();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      disposed = true;
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [now]);

  const effectiveNow = now ?? liveNow;
  const display = useMemo(
    () => buildClockDisplayData(effectiveNow),
    [effectiveNow]
  );

  // Update SVG aria-label at most once per minute
  const ariaRef = useRef<{ minuteKey: string; label: string }>({
    minuteKey: '',
    label: '',
  });
  if (ariaRef.current.minuteKey !== display.minuteKey) {
    ariaRef.current = {
      minuteKey: display.minuteKey,
      label: `Clock ${display.hoursText}:${display.minutesText}:${display.secondsText} ${display.periodText}, ${display.ariaDateText}`,
    };
  }

  return (
    <div
      data-testid="clock-card-wrapper"
      data-no-drawer-swipe="true"
      className={`w-full shrink-0 ${className}`.trim()}
    >
      <svg
        data-testid="clock-card-svg"
        width="100%"
        viewBox={`0 0 ${CARD_WIDTH} ${CARD_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={ariaRef.current.label}
        className="w-full h-auto block aspect-[400/170]"
      >
        {/* Card container */}
        <rect
          data-testid="clock-card-bg"
          x={CARD_BORDER_WIDTH / 2}
          y={CARD_BORDER_WIDTH / 2}
          width={CARD_WIDTH - CARD_BORDER_WIDTH}
          height={CARD_HEIGHT - CARD_BORDER_WIDTH}
          rx={CARD_RADIUS}
          ry={CARD_RADIUS}
          fill={CLOCK_COLORS.CARD_BG}
          stroke={CLOCK_COLORS.CARD_BORDER}
          strokeWidth={CARD_BORDER_WIDTH}
        />

        {/* LEFT: Analog Squircle Clock centered at (85, 85) */}
        <g data-testid="clock-analog">
          <path
            data-testid="clock-squircle"
            d={SQUIRCLE_PATH_D}
            fill={CLOCK_COLORS.FACE}
            stroke={CLOCK_COLORS.NAVY}
            strokeWidth={SQUIRCLE_RIM_WIDTH}
            strokeLinejoin="round"
          />

          {/* 60 Equal-Arc Ticks */}
          <g data-testid="clock-ticks">
            {CLOCK_TICKS.map((t) => (
              <line
                key={t.index}
                data-testid={
                  t.isTwelve
                    ? 'clock-tick-12'
                    : t.isHour
                      ? `clock-tick-hour-${t.index}`
                      : `clock-tick-min-${t.index}`
                }
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={t.color}
                strokeWidth={t.width}
                strokeLinecap="round"
              />
            ))}
          </g>

          {/* 12 Numerals */}
          <g data-testid="clock-numerals">
            {CLOCK_NUMERALS.map((n) => (
              <text
                key={n.value}
                data-testid={`clock-numeral-${n.value}`}
                x={n.x}
                y={n.y}
                fill={n.color}
                fontSize={NUMERAL_FONT_SIZE}
                fontWeight={NUMERAL_FONT_WEIGHT}
                fontFamily={DIGIT_FONT_FAMILY}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {n.label}
              </text>
            ))}
          </g>

          {/* Hands (drawn above numerals, pivot at 85, 85) */}
          <g data-testid="clock-hands">
            <polygon
              data-testid="clock-hand-hour"
              data-angle={String(display.handAngles.hour)}
              points={HOUR_HAND_POINTS_STR}
              fill={CLOCK_COLORS.RED}
              stroke={CLOCK_COLORS.FACE}
              strokeWidth={1}
              strokeLinejoin="round"
              transform={`translate(${CLOCK_CENTER_X}, ${CLOCK_CENTER_Y}) rotate(${display.handAngles.hour})`}
            />
            <polygon
              data-testid="clock-hand-minute"
              data-angle={String(display.handAngles.minute)}
              points={MINUTE_HAND_POINTS_STR}
              fill={CLOCK_COLORS.NAVY}
              stroke={CLOCK_COLORS.FACE}
              strokeWidth={1}
              strokeLinejoin="round"
              transform={`translate(${CLOCK_CENTER_X}, ${CLOCK_CENTER_Y}) rotate(${display.handAngles.minute})`}
            />
            <line
              data-testid="clock-hand-second"
              data-angle={String(display.handAngles.second)}
              x1={SECOND_HAND_SPEC.x1}
              y1={SECOND_HAND_SPEC.y1}
              x2={SECOND_HAND_SPEC.x2}
              y2={SECOND_HAND_SPEC.y2}
              stroke={CLOCK_COLORS.GREEN}
              strokeWidth={SECOND_HAND_SPEC.width}
              strokeLinecap="round"
              transform={`translate(${CLOCK_CENTER_X}, ${CLOCK_CENTER_Y}) rotate(${display.handAngles.second})`}
            />
            <circle
              data-testid="clock-center-cap-outer"
              cx={CLOCK_CENTER_X}
              cy={CLOCK_CENTER_Y}
              r={CENTER_CAP_SPEC.outerRadius}
              fill={CLOCK_COLORS.NAVY}
            />
            <circle
              data-testid="clock-center-cap-inner"
              cx={CLOCK_CENTER_X}
              cy={CLOCK_CENTER_Y}
              r={CENTER_CAP_SPEC.innerRadius}
              fill={CLOCK_COLORS.WHITE}
            />
          </g>
        </g>

        {/* Vertical Divider */}
        <line
          data-testid="clock-vertical-divider"
          x1={VERTICAL_DIVIDER_SPEC.x}
          y1={VERTICAL_DIVIDER_SPEC.y1}
          x2={VERTICAL_DIVIDER_SPEC.x}
          y2={VERTICAL_DIVIDER_SPEC.y2}
          stroke={CLOCK_COLORS.DIVIDER}
          strokeWidth={VERTICAL_DIVIDER_SPEC.width}
        />

        {/* RIGHT: Digital Time, AM/PM Pill, Date Row & Sunday-First Week Strip */}
        <g data-testid="clock-digital-block">
          <text
            data-testid="clock-hours"
            x={DIGITAL_LAYOUT.hoursX}
            y={DIGITAL_LAYOUT.baselineY}
            fontFamily={DIGIT_FONT_FAMILY}
            fontWeight={700}
            fontSize={DIGITAL_LAYOUT.fontSize}
            fill={CLOCK_COLORS.RED}
            textLength={DIGITAL_LAYOUT.hoursWidth}
            lengthAdjust="spacingAndGlyphs"
          >
            {display.hoursText}
          </text>

          <circle
            data-testid="clock-colon-top"
            cx={DIGITAL_LAYOUT.colonX}
            cy={DIGITAL_LAYOUT.colonY1}
            r={DIGITAL_LAYOUT.colonRadius}
            fill={CLOCK_COLORS.NAVY}
          />
          <circle
            data-testid="clock-colon-bottom"
            cx={DIGITAL_LAYOUT.colonX}
            cy={DIGITAL_LAYOUT.colonY2}
            r={DIGITAL_LAYOUT.colonRadius}
            fill={CLOCK_COLORS.NAVY}
          />

          <text
            data-testid="clock-minutes"
            x={DIGITAL_LAYOUT.minutesX}
            y={DIGITAL_LAYOUT.baselineY}
            fontFamily={DIGIT_FONT_FAMILY}
            fontWeight={700}
            fontSize={DIGITAL_LAYOUT.fontSize}
            fill={CLOCK_COLORS.NAVY}
            textLength={DIGITAL_LAYOUT.minutesWidth}
            lengthAdjust="spacingAndGlyphs"
          >
            {display.minutesText}
          </text>

          {/* AM/PM Pill */}
          <g data-testid="clock-period-pill">
            <rect
              x={DIGITAL_LAYOUT.pillX}
              y={DIGITAL_LAYOUT.pillY}
              width={DIGITAL_LAYOUT.pillWidth}
              height={DIGITAL_LAYOUT.pillHeight}
              rx={DIGITAL_LAYOUT.pillRadius}
              ry={DIGITAL_LAYOUT.pillRadius}
              fill={CLOCK_COLORS.GREEN_TINT}
              stroke={CLOCK_COLORS.GREEN_BORDER}
              strokeWidth={DIGITAL_LAYOUT.pillStrokeWidth}
            />
            <text
              data-testid="clock-period-text"
              x={DIGITAL_LAYOUT.pillTextX}
              y={DIGITAL_LAYOUT.pillTextY}
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily={DIGIT_FONT_FAMILY}
              fontWeight={700}
              fontSize={DIGITAL_LAYOUT.pillFontSize}
              fill={CLOCK_COLORS.GREEN}
            >
              {display.periodText}
            </text>
          </g>

          <text
            data-testid="clock-seconds"
            x={DIGITAL_LAYOUT.secondsX}
            y={DIGITAL_LAYOUT.secondsBaselineY}
            fontFamily={DIGIT_FONT_FAMILY}
            fontWeight={700}
            fontSize={DIGITAL_LAYOUT.secondsFontSize}
            fill={CLOCK_COLORS.GREEN}
            textLength={DIGITAL_LAYOUT.secondsWidth}
            lengthAdjust="spacingAndGlyphs"
          >
            {display.secondsText}
          </text>

          {/* Horizontal Divider above Date (solid, round caps, no gradient) */}
          <line
            data-testid="clock-date-divider"
            x1={HORIZONTAL_DIVIDER_SPEC.x1}
            y1={HORIZONTAL_DIVIDER_SPEC.y}
            x2={HORIZONTAL_DIVIDER_SPEC.x2}
            y2={HORIZONTAL_DIVIDER_SPEC.y}
            stroke={CLOCK_COLORS.DIVIDER}
            strokeWidth={HORIZONTAL_DIVIDER_SPEC.width}
            strokeLinecap="round"
          />

          {/* Date Row */}
          <text
            data-testid="clock-date"
            x={DATE_ROW_LAYOUT.x1}
            y={DATE_ROW_LAYOUT.baselineY}
            fontFamily={DIGIT_FONT_FAMILY}
            fontWeight={DATE_ROW_LAYOUT.fontWeight}
            fontSize={DATE_ROW_LAYOUT.fontSize}
            fill={CLOCK_COLORS.NAVY}
            textLength={DATE_ROW_LAYOUT.textLength}
            lengthAdjust="spacing"
            xmlSpace="preserve"
          >
            <tspan data-testid="clock-date-weekday" fill={CLOCK_COLORS.RED}>
              {display.weekdayText}
            </tspan>
            <tspan data-testid="clock-date-daymonth" fill={CLOCK_COLORS.NAVY}>
              {` ${display.dayMonthText}`}
            </tspan>
            <tspan data-testid="clock-date-year" fill={CLOCK_COLORS.GREEN}>
              {display.yearText}
            </tspan>
          </text>

          {/* Sunday-First Week Strip */}
          <g data-testid="clock-week-strip">
            {display.weekChips.map((chip) => (
              <g key={chip.col} data-testid={`clock-week-col-${chip.col}`}>
                <text
                  data-testid={`clock-week-letter-${chip.col}`}
                  x={chip.cx}
                  y={WEEK_STRIP_LAYOUT.letterY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontFamily={DIGIT_FONT_FAMILY}
                  fontWeight={700}
                  fontSize={WEEK_STRIP_LAYOUT.letterFontSize}
                  fill={chip.letterColor}
                >
                  {chip.letter}
                </text>
                <circle
                  data-testid={`clock-week-chip-${chip.col}`}
                  data-today={chip.isToday ? 'true' : 'false'}
                  data-sunday={chip.isSunday ? 'true' : 'false'}
                  data-iso={chip.isoDate}
                  cx={chip.cx}
                  cy={WEEK_STRIP_LAYOUT.chipY}
                  r={WEEK_STRIP_LAYOUT.chipRadius}
                  fill={chip.chipFill}
                />
                <text
                  data-testid={`clock-week-day-${chip.col}`}
                  x={chip.cx}
                  y={WEEK_STRIP_LAYOUT.chipY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontFamily={DIGIT_FONT_FAMILY}
                  fontWeight={700}
                  fontSize={WEEK_STRIP_LAYOUT.chipFontSize}
                  fill={chip.chipTextColor}
                >
                  {chip.dayNumber}
                </text>
              </g>
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
});
