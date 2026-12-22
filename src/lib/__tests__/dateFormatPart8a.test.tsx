// @vitest-environment jsdom
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDateFormatCache,
  formatDate,
  formatDateRelative,
  formatDateTime,
  formatFilenameDateStamp,
  formatFilenameDateTimeStamp,
  formatFilenamePreciseStamp,
  formatIsoToDateInput,
  formatTime,
  getAppTimeFormat,
  isRecognizedBackupFilename,
  parseUserDate,
  parseUserDateTime,
  setAppTimeFormat,
} from '../dateFormat';
import { formatBackupFilename } from '../cryptoBackup';
import { formatSafetySnapshotFilename } from '../providerCatalog';
import {
  formatSyncArchiveFilename,
  isSyncArchiveFilename,
  selectStaleArchivesByTimestamp,
} from '../providers';
import { DateInputDDMMYYYY } from '../../components/ui/DateInputDDMMYYYY';

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      collectSourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('PART 8A — shared DD-MM-YYYY date formatter & parser', () => {
  beforeEach(() => {
    clearDateFormatCache();
    setAppTimeFormat('12h');
  });

  afterEach(() => {
    setAppTimeFormat('12h');
  });

  it('formats month ends, leap day, single-digit days/months, year boundaries, and DST days as DD-MM-YYYY', () => {
    const cases: Array<[Date | string, string]> = [
      ['2026-01-31', '31-01-2026'],
      ['2026-02-28', '28-02-2026'],
      ['2024-02-29', '29-02-2024'],
      ['2026-03-05', '05-03-2026'],
      ['2026-03-08', '08-03-2026'], // US DST spring forward
      ['2026-04-30', '30-04-2026'],
      ['2026-11-01', '01-11-2026'], // US DST fall back
      ['2026-12-31', '31-12-2026'],
      ['2027-01-01', '01-01-2027'],
      [new Date(2026, 11, 22, 18, 30, 5), '22-12-2026'],
      [new Date(2024, 1, 29, 0, 5, 0), '29-02-2024'],
      ['22-12-2026', '22-12-2026'],
    ];

    for (const [input, expected] of cases) {
      expect(formatDate(input)).toBe(expected);
      // Repeated call hits cache and stays identical
      expect(formatDate(input)).toBe(expected);
    }

    expect(formatDate(null)).toBe('—');
    expect(formatDate('')).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });

  it('respects 12h/24h time preference while always printing DD-MM-YYYY', () => {
    const sample = new Date(2026, 11, 22, 18, 5, 9);
    expect(getAppTimeFormat()).toBe('12h');
    expect(formatTime(sample)).toBe('06:05 PM');
    expect(formatTime(sample, { seconds: true })).toBe('06:05:09 PM');
    expect(formatDateTime(sample)).toBe('22-12-2026 06:05 PM');

    setAppTimeFormat('24h');
    expect(getAppTimeFormat()).toBe('24h');
    expect(formatTime(sample)).toBe('18:05');
    expect(formatTime(sample, { seconds: true })).toBe('18:05:09');
    expect(formatDateTime(sample)).toBe('22-12-2026 18:05');
    expect(formatDateTime(new Date(2026, 11, 22, 0, 15), { timeFormat: '12h' })).toBe(
      '22-12-2026 12:15 AM'
    );
  });

  it('keeps full DD-MM-YYYY next to Today/Yesterday in formatDateRelative', () => {
    const now = new Date(2026, 11, 22, 14, 0, 0);
    const today = new Date(2026, 11, 22, 9, 30, 0);
    const yesterday = new Date(2026, 11, 21, 23, 45, 0);
    const earlier = new Date(2026, 11, 10, 8, 0, 0);

    expect(formatDateRelative(today, now)).toBe('Today · 22-12-2026');
    expect(formatDateRelative(yesterday, now)).toBe('Yesterday · 21-12-2026');
    expect(formatDateRelative(earlier, now)).toBe('10-12-2026');
    expect(formatDateRelative(today, now, { includeTime: true })).toBe(
      'Today · 22-12-2026 09:30 AM'
    );
    expect(formatDateRelative(yesterday, now, { includeTime: true, timeFormat: '24h' })).toBe(
      'Yesterday · 21-12-2026 23:45'
    );

    // DST-safe calendar day diff (spring-forward boundary)
    const dstNow = new Date(2026, 2, 9, 2, 0, 0);
    const dstYesterday = new Date(2026, 2, 8, 1, 0, 0);
    expect(formatDateRelative(dstYesterday, dstNow)).toBe('Yesterday · 08-03-2026');
  });

  it('caches repeated lookups for fast note list rendering', () => {
    const inputs = Array.from(
      { length: 200 },
      (_, i) => new Date(2026, 0, 1 + (i % 30), 10, i % 60).toISOString()
    );
    // Warm up
    for (const s of inputs) formatDate(s);
    const t0 = performance.now();
    for (let round = 0; round < 20; round++) {
      for (const s of inputs) {
        const out = formatDate(s);
        if (!/^\d{2}-\d{2}-\d{4}$/.test(out)) throw new Error(`bad output: ${out}`);
      }
    }
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(250);
  });

  it('parses valid DD-MM-YYYY / DD/MM/YYYY / DD.MM.YYYY inputs and rejects impossible or swapped dates', () => {
    expect(parseUserDate('22-12-2026')).toEqual({
      year: 2026,
      month: 12,
      day: 22,
      iso: '2026-12-22',
      formatted: '22-12-2026',
    });
    expect(parseUserDate('5/3/2026')?.iso).toBe('2026-03-05');
    expect(parseUserDate('05.03.2026')?.formatted).toBe('05-03-2026');
    expect(parseUserDate('29-02-2024')?.iso).toBe('2024-02-29'); // leap year

    // Reject impossible dates and never swap day/month
    expect(parseUserDate('29-02-2025')).toBeNull(); // non-leap year
    expect(parseUserDate('32-01-2026')).toBeNull();
    expect(parseUserDate('13-13-2026')).toBeNull();
    expect(parseUserDate('02/30/2026')).toBeNull(); // MM/DD attempt rejected
    expect(parseUserDate('12/22/2026')).toBeNull(); // month=22 rejected, never swapped
    expect(parseUserDate('2026-12-22')).toBeNull(); // ISO not accepted as user DD-MM-YYYY
    expect(parseUserDate('05-03/2026')).toBeNull(); // mixed separators rejected
    expect(parseUserDate('')).toBeNull();

    const parsedDt = parseUserDateTime('22-12-2026 06:30 PM');
    expect(parsedDt).not.toBeNull();
    expect(formatDateTime(parsedDt, { timeFormat: '24h' })).toBe('22-12-2026 18:30');
    expect(parseUserDateTime('29-02-2025 10:00')).toBeNull();
    expect(parseUserDateTime('22-12-2026 25:00')).toBeNull();
    expect(formatIsoToDateInput('2026-12-22')).toBe('22-12-2026');
  });
});

describe('PART 8A — DateInputDDMMYYYY custom picker', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('displays DD-MM-YYYY, accepts typed valid dates, rejects invalid ones, and avoids native date inputs', () => {
    const onChange = vi.fn();
    act(() => {
      root.render(
        <DateInputDDMMYYYY value="2026-12-21" onChange={onChange} testId="test-ddmm" />
      );
    });

    const input = container.querySelector('[data-testid="test-ddmm"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.type).toBe('text');
    expect(input.value).toBe('21-12-2026');
    expect(container.querySelector('input[type="date"], input[type="datetime-local"]')).toBeNull();

    const setInputValue = (el: HTMLInputElement, next: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(el, next);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };

    // Valid slash input emits YYYY-MM-DD
    act(() => {
      setInputValue(input, '05/03/2026');
    });
    expect(onChange).toHaveBeenLastCalledWith('2026-03-05');

    // Invalid impossible date does not emit a swapped date
    const prevCalls = onChange.mock.calls.length;
    act(() => {
      setInputValue(input, '29-02-2025');
      input.dispatchEvent(new Event('blur', { bubbles: true }));
    });
    expect(onChange.mock.calls.length).toBe(prevCalls);
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });
});

describe('PART 8A — filenames, legacy recognition & timestamp retention', () => {
  it('generates DD-MM-YYYY filenames and still recognizes legacy YYYY-MM-DD filenames', () => {
    const d = new Date(2026, 11, 22, 18, 30, 45, 7);
    expect(formatFilenameDateStamp(d)).toBe('22-12-2026');
    expect(formatFilenameDateTimeStamp(d)).toBe('22-12-2026-1830');
    expect(formatFilenamePreciseStamp(d)).toBe('22-12-2026-183045-007');
    expect(formatBackupFilename(d)).toBe('JivanLekh-backup-22-12-2026-1830.json');
    expect(formatSafetySnapshotFilename(d)).toBe(
      'JivanLekh-safety-before-import-22-12-2026-1830.json'
    );

    const syncName = formatSyncArchiveFilename('jivanlekh-sync', d);
    expect(syncName).toBe('jivanlekh-sync.replaced-22-12-2026-183045-007.json');
    expect(isSyncArchiveFilename(syncName, 'jivanlekh-sync')).toBe(true);
    expect(
      isSyncArchiveFilename(
        'jivanlekh-sync.replaced-2026-12-21T10-20-30-001Z.json',
        'jivanlekh-sync'
      )
    ).toBe(true);
    expect(isSyncArchiveFilename('random.json', 'jivanlekh-sync')).toBe(false);

    expect(isRecognizedBackupFilename('JivanLekh-backup-22-12-2026-1830.json')).toBe(true);
    expect(isRecognizedBackupFilename('JivanLekh-backup-2026-12-21-1830.json')).toBe(true);
    expect(isRecognizedBackupFilename('JivanLekh-export-22-12-2026.json')).toBe(true);
    expect(isRecognizedBackupFilename('JivanLekh-export-2026-12-21.json')).toBe(true);
    expect(isRecognizedBackupFilename('JivanLekh-encrypted-22-12-2026.jlbackup.json')).toBe(
      true
    );
    expect(isRecognizedBackupFilename('notes.json')).toBe(false);
  });

  it('retains newest sync archives by metadata timestamp, never by alphabetical filename', () => {
    // Filenames intentionally disagree with real timestamps (DD-MM-YYYY sorts by day!)
    const archives = [
      { name: 'jivanlekh-sync.replaced-31-01-2026-090000-000.json', ts: Date.parse('2026-01-31T09:00:00Z') },
      { name: 'jivanlekh-sync.replaced-02-12-2026-090000-000.json', ts: Date.parse('2026-12-02T09:00:00Z') },
      { name: 'jivanlekh-sync.replaced-25-05-2026-090000-000.json', ts: Date.parse('2026-05-25T09:00:00Z') },
      { name: 'jivanlekh-sync.replaced-01-12-2026-120000-000.json', ts: Date.parse('2026-12-01T12:00:00Z') },
    ];

    const stale = selectStaleArchivesByTimestamp(archives, (a) => a.ts, 2);
    expect(stale.map((a) => a.name)).toEqual([
      'jivanlekh-sync.replaced-25-05-2026-090000-000.json',
      'jivanlekh-sync.replaced-31-01-2026-090000-000.json',
    ]);
  });
});

describe('PART 8A — static UI scan for forbidden date APIs and native date inputs', () => {
  it('contains no toLocaleDateString, toLocaleTimeString, Intl.DateTimeFormat, or native date inputs in UI/lib code', () => {
    const rootDir = process.cwd();
    const files = [
      path.join(rootDir, 'src', 'App.tsx'),
      ...collectSourceFiles(path.join(rootDir, 'src', 'components')),
      ...collectSourceFiles(path.join(rootDir, 'src', 'lib')),
    ];

    const forbidden: Array<[string, RegExp]> = [
      ['toLocaleDateString', /\.toLocaleDateString\s*\(/],
      ['toLocaleTimeString', /\.toLocaleTimeString\s*\(/],
      ['Intl.DateTimeFormat', /\bIntl\.DateTimeFormat\b/],
      ['input type="date"', /type\s*=\s*['"]date['"]/],
      ['input type="datetime-local"', /type\s*=\s*['"]datetime-local['"]/],
      ['MM/DD display placeholder', /\bMM\/DD\/YYYY\b/],
    ];

    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(rootDir, file).replace(/\\/g, '/');
      if (rel === 'src/lib/dateFormat.ts') continue;
      const code = stripComments(fs.readFileSync(file, 'utf8'));
      for (const [label, re] of forbidden) {
        if (re.test(code)) {
          violations.push(`${rel}: ${label}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
