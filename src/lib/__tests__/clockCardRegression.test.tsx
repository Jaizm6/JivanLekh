import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClockCard } from '../../components/clock/ClockCard';

describe('ClockCard regression baseline (time text, AM/PM text, date text, hand angles)', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const cases = [
    {
      label: 'midnight 00:00:00',
      now: new Date(2026, 11, 28, 0, 0, 0),
      hh: '12',
      mm: '00',
      ss: '00',
      period: 'AM',
      date: 'MON 28-12-2026',
      hourAngle: 0,
      minAngle: 0,
      secAngle: 0,
    },
    {
      label: '03:00:00 AM',
      now: new Date(2026, 11, 28, 3, 0, 0),
      hh: '03',
      mm: '00',
      ss: '00',
      period: 'AM',
      date: 'MON 28-12-2026',
      hourAngle: 90,
      minAngle: 0,
      secAngle: 0,
    },
    {
      label: '06:00:00 AM',
      now: new Date(2026, 11, 28, 6, 0, 0),
      hh: '06',
      mm: '00',
      ss: '00',
      period: 'AM',
      date: 'MON 28-12-2026',
      hourAngle: 180,
      minAngle: 0,
      secAngle: 0,
    },
    {
      label: '09:00:00 AM',
      now: new Date(2026, 11, 28, 9, 0, 0),
      hh: '09',
      mm: '00',
      ss: '00',
      period: 'AM',
      date: 'MON 28-12-2026',
      hourAngle: 270,
      minAngle: 0,
      secAngle: 0,
    },
    {
      label: '11:59:59 AM',
      now: new Date(2026, 11, 28, 11, 59, 59),
      hh: '11',
      mm: '59',
      ss: '59',
      period: 'AM',
      date: 'MON 28-12-2026',
      hourAngle: 11 * 30 + 59 * 0.5 + 59 * (0.5 / 60),
      minAngle: 59 * 6 + 59 * 0.1,
      secAngle: 59 * 6,
    },
    {
      label: 'noon 12:00:00 PM',
      now: new Date(2026, 11, 28, 12, 0, 0),
      hh: '12',
      mm: '00',
      ss: '00',
      period: 'PM',
      date: 'MON 28-12-2026',
      hourAngle: 0,
      minAngle: 0,
      secAngle: 0,
    },
    {
      label: '03:22:06 PM',
      now: new Date(2026, 11, 28, 15, 22, 6),
      hh: '03',
      mm: '22',
      ss: '06',
      period: 'PM',
      date: 'MON 28-12-2026',
      hourAngle: 3 * 30 + 22 * 0.5 + 6 * (0.5 / 60),
      minAngle: 22 * 6 + 6 * 0.1,
      secAngle: 6 * 6,
    },
    {
      label: '23:51:53 PM',
      now: new Date(2026, 11, 28, 23, 51, 53),
      hh: '11',
      mm: '51',
      ss: '53',
      period: 'PM',
      date: 'MON 28-12-2026',
      hourAngle: 11 * 30 + 51 * 0.5 + 53 * (0.5 / 60),
      minAngle: 51 * 6 + 53 * 0.1,
      secAngle: 53 * 6,
    },
  ];

  for (const c of cases) {
    it(`preserves rendered time, AM/PM, date, and hand angles for ${c.label}`, () => {
      act(() => {
        root.render(<ClockCard now={c.now} />);
      });
      expect(host.querySelector('[data-testid="clock-hours"]')?.textContent).toBe(c.hh);
      expect(host.querySelector('[data-testid="clock-minutes"]')?.textContent).toBe(c.mm);
      expect(host.querySelector('[data-testid="clock-seconds"]')?.textContent).toBe(c.ss);
      expect(host.querySelector('[data-testid="clock-period-text"]')?.textContent).toBe(c.period);
      expect(host.querySelector('[data-testid="clock-date"]')?.textContent).toBe(c.date);

      const hAng = Number(host.querySelector('[data-testid="clock-hand-hour"]')?.getAttribute('data-angle'));
      const mAng = Number(host.querySelector('[data-testid="clock-hand-minute"]')?.getAttribute('data-angle'));
      const sAng = Number(host.querySelector('[data-testid="clock-hand-second"]')?.getAttribute('data-angle'));
      expect(hAng).toBeCloseTo(c.hourAngle, 6);
      expect(mAng).toBeCloseTo(c.minAngle, 6);
      expect(sAng).toBeCloseTo(c.secAngle, 6);
    });
  }
});
