import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearIssueEvents,
  getIssueEvents,
  getIssueRingStats,
  getLatestMarkedMoment,
  ISSUE_RING_MAX_BYTES,
  ISSUE_RING_MAX_EVENTS,
  recordAnomaly,
  recordBreadcrumb,
  recordMarkedMoment,
  recordPasteEvent,
  recordSlowAction,
  registerLogRedactionValues,
  resetAppLogForTests,
  setIssueContext,
} from '../appLog';
import {
  buildIssueReport,
  DEFAULT_ISSUE_REPORT_MAX_BYTES,
  detectPasteLineCounts,
  ISSUE_REPORT_HEADER_LINE,
} from '../issueReport';
import { DiagnosticsPanel } from '../../components/DiagnosticsPanel';

const DIST_ASSETS_DIR = path.resolve(process.cwd(), 'dist/assets');
const MAIN_BUNDLE_MAX_BYTES = 702_971;

describe('PART 1B — Copyable issue report', () => {
  beforeEach(() => {
    resetAppLogForTests();
    vi.restoreAllMocks();
  });

  it('caps the ring buffer at 500 events and keeps newest', () => {
    for (let i = 0; i < 650; i++) {
      recordBreadcrumb(`step-${i}`, 'test');
    }
    const events = getIssueEvents();
    const stats = getIssueRingStats();
    expect(events.length).toBeLessThanOrEqual(ISSUE_RING_MAX_EVENTS);
    expect(stats.bytes).toBeLessThanOrEqual(ISSUE_RING_MAX_BYTES);
    expect(events[events.length - 1]?.msg).toBe('step-649');
    expect(events.some((e) => e.msg === 'step-0')).toBe(false);
  });

  it('caps the ring buffer by byte size (200 KB) even with fewer than 500 events', () => {
    const seedTail = 'alpha beta gamma delta epsilon '.repeat(6).slice(0, 160);
    for (let i = 0; i < 60; i++) {
      recordAnomaly('SEED', `seed-${i} ${seedTail}`);
    }
    const markTail = 'check list paste delay issue '.repeat(6).slice(0, 140);
    for (let i = 0; i < 20; i++) {
      recordMarkedMoment(`mark-${i} ${markTail}`);
    }
    const stats = getIssueRingStats();
    expect(stats.bytes).toBeLessThanOrEqual(ISSUE_RING_MAX_BYTES);
    expect(stats.count).toBeLessThan(80);
    expect(getIssueEvents()[getIssueEvents().length - 1]?.msg.startsWith('mark-19 ')).toBe(true);
  });

  it('never leaks secret workspace strings into the generated report', () => {
    const secrets = [
      'TOP_SECRET_NOTE_BODY_9911',
      'PRIVATE_NOTE_TITLE_8822',
      'CONFIDENTIAL_TAG_7733',
      'HIDDEN_FOLDER_NAME_6644',
      'SECRET_FILENAME_5555.md',
      'https://private.example.com/vault/4466',
      'SUPER_PASSPHRASE_3377',
      'ya29.FAKE_OAUTH_TOKEN_2288',
      'VAULTED_DIARY_LINE_1199',
    ];
    registerLogRedactionValues(secrets);

    // Attempt to record secrets through multiple paths
    recordBreadcrumb(`open ${secrets[1]}`, 'nav');
    recordAnomaly('TEST_ERR', `Failed on ${secrets[0]} tag=${secrets[2]} folder=${secrets[3]}`);
    recordAnomaly('FILE_ERR', `file=${secrets[4]} url=${secrets[5]}`);
    recordAnomaly('AUTH_ERR', `passphrase=${secrets[6]} token=${secrets[7]} vault=${secrets[8]}`);
    recordMarkedMoment(`saw issue in ${secrets[0]} with ${secrets[6]}`);

    const report = buildIssueReport({
      range: 'all',
      env: {
        appVersion: '2.0.0',
        notesCount: 12,
        journalCount: 4,
        syncState: 'gdrive:connected:synced',
        backupState: 'local_device:daily',
      },
    });

    for (const secret of secrets) {
      expect(report).not.toContain(secret);
    }
    // Counts only remain present
    expect(report).toContain('counts: notes=12 journal=4');
  });

  it('keeps default 5m report under 6 KB and orders sections correctly', () => {
    const now = Date.now();
    setIssueContext({ page: 'notes', viewMode: 'compact', skin: 'warm-cream', mode: 'light' });

    // Record 300+ events within the last 5 minutes
    for (let i = 0; i < 250; i++) {
      recordBreadcrumb(`nav-action-${i}-with-extra-detail`, 'ui');
    }
    for (let i = 0; i < 30; i++) {
      recordSlowAction('typing', 65 + i, 16);
      recordAnomaly('PASTE_CHECKLIST_MISMATCH', 'Expected 5 todo blocks, got 3', {
        expected: 5,
        actual: 3,
      });
    }
    recordPasteEvent({
      formats: ['text/plain', 'text/html'],
      sizeBytes: 12 * 1024,
      lineCounts: detectPasteLineCounts('- [ ] a\n- [x] b\n- c\n# H1\n\n```js\n```'),
      blocksCreated: 4,
      parseMs: 4.2,
      renderMs: 3.1,
    });
    recordMarkedMoment('Checklist lost boxes after paste');

    const report = buildIssueReport({
      range: '5m',
      env: {
        appVersion: '2.0.0',
        now: now + 10,
        notesCount: 42,
        journalCount: 15,
      },
    });

    const byteSize = new TextEncoder().encode(report).byteLength;
    expect(byteSize).toBeLessThanOrEqual(DEFAULT_ISSUE_REPORT_MAX_BYTES);

    // Header + section order
    expect(report.startsWith(ISSUE_REPORT_HEADER_LINE)).toBe(true);
    const idxMarked = report.indexOf('== Marked moment ==');
    const idxIssues = report.indexOf('== Auto-detected issues ==');
    const idxSlow = report.indexOf('== Slow actions (top 10) ==');
    const idxTimeline = report.indexOf('== Timeline');
    expect(idxMarked).toBeGreaterThan(0);
    expect(idxIssues).toBeGreaterThan(idxMarked);
    expect(idxSlow).toBeGreaterThan(idxIssues);
    expect(idxTimeline).toBeGreaterThan(idxSlow);

    // DD-MM-YYYY date stamp format (no slashes)
    expect(report).toMatch(/\d{2}-\d{2}-\d{4} \d{2}:\d{2}/);
  });

  it('attaches only the last 60 seconds of events when marking a moment', () => {
    const base = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(base - 120_000);
    recordBreadcrumb('old-event-2m-ago', 'nav');

    vi.spyOn(Date, 'now').mockReturnValue(base - 20_000);
    recordBreadcrumb('recent-event-20s-ago', 'editor');

    vi.spyOn(Date, 'now').mockReturnValue(base);
    const marked = recordMarkedMoment('Cursor jumped unexpectedly');

    expect(marked).not.toBeNull();
    const latest = getLatestMarkedMoment();
    expect(latest?.id).toBe(marked?.id);
    const attachedMsgs = (latest?.attached ?? []).map((e) => e.msg);
    expect(attachedMsgs).toContain('recent-event-20s-ago');
    expect(attachedMsgs).not.toContain('old-event-2m-ago');
  });

  it('keeps logging overhead under 0.2 ms per event', () => {
    // Warm up
    for (let i = 0; i < 20; i++) recordBreadcrumb('warmup', 'perf');
    clearIssueEvents();

    const iterations = 200;
    const t0 = performance.now();
    for (let i = 0; i < iterations; i++) {
      recordBreadcrumb(`evt-${i}`, 'editor');
    }
    const elapsedPerEvent = (performance.now() - t0) / iterations;
    expect(elapsedPerEvent).toBeLessThan(0.2);
  });

  it('keeps issueReport and MarkMomentModal lazy-loaded and main bundle within ceiling', () => {
    if (!existsSync(DIST_ASSETS_DIR)) return;
    const files = readdirSync(DIST_ASSETS_DIR);
    const mainFile = files.find((f) => /^index-.*\.js$/.test(f));
    expect(mainFile).toBeTruthy();
    if (!mainFile) return;
    const mainPath = path.join(DIST_ASSETS_DIR, mainFile);
    const size = statSync(mainPath).size;
    expect(size).toBeLessThanOrEqual(MAIN_BUNDLE_MAX_BYTES);

    const mainCode = readFileSync(mainPath, 'utf8');
    expect(mainCode).not.toContain(ISSUE_REPORT_HEADER_LINE);
    expect(mainCode).not.toContain('What looked wrong?');
  });

  it('renders copyable issue report controls inside DiagnosticsPanel', async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <DiagnosticsPanel
          issueEnv={{
            notesCount: 5,
            journalCount: 2,
            perfLite: false,
            syncState: 'none',
            backupState: 'none',
          }}
        />
      );
    });

    const card = container.querySelector('[data-testid="diagnostics-issue-report-card"]');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain('Copy report');
    expect(card?.textContent).toContain('Mark this moment');
    expect(card?.textContent).toContain('Last 5 min');
    expect(card?.textContent).toContain('Last 30');
    expect(card?.textContent).toContain('Everything');

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
