// @vitest-environment jsdom
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotebookItem, NoteItem } from '../../types/jivanlekh';
import {
  adjustEntryTimeByMinutes,
  computeLocalDateKey,
  createJournalNoteItem,
  resolveJournalDateTimePatch,
} from '../journalModel';
import {
  buildMetadataIndex,
  getFilteredJournalDayGroups,
  getJournalCountForDate,
  upsertNoteInMetadataIndex,
} from '../metadataIndex';
import {
  DAY_NOTES_SAFETY_COPY_KEY,
  isDayNotesMigrationVerified,
  JOURNAL_MIGRATION_DONE_KEY,
  JOURNAL_MIGRATION_PROGRESS_KEY,
  migrateDayNotesToJournal,
  readDayNotesSafetyCopy,
} from '../journalMigration';
import { createIncrementalSearchIndex } from '../journalSearch';
import { QuickLogSheet } from '../../components/QuickLogSheet';
import { JournalView } from '../../components/JournalView';
import { WeeklyDateStrip } from '../../components/ui/WeeklyDateStrip';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function makeNote(overrides: Partial<NoteItem>): NoteItem {
  const nowIso = '2026-12-22T10:00:00.000Z';
  return {
    id: overrides.id ?? `n_${Math.random().toString(36).slice(2, 8)}`,
    title: overrides.title ?? '',
    content: overrides.content ?? '',
    notebookId: overrides.notebookId ?? null,
    workspaceId: overrides.workspaceId ?? 'ws_personal',
    tags: overrides.tags ?? [],
    pinned: overrides.pinned ?? false,
    favorite: overrides.favorite ?? false,
    locked: overrides.locked ?? false,
    createdAt: overrides.createdAt ?? nowIso,
    updatedAt: overrides.updatedAt ?? nowIso,
    deletedAt: overrides.deletedAt ?? null,
    ...overrides,
  };
}

describe('PART 8B — local dateKey (midnight, DST, timezone changes, moving days)', () => {
  const origTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = origTz;
  });

  it('uses local device calendar day around midnight, DST, and timezone changes (never UTC)', () => {
    // 2026-12-21T20:30:00Z is 22-12-2026 02:00 in Asia/Kolkata, 21-12-2026 12:30 in America/Los_Angeles
    const lateUtc = '2026-12-21T20:30:00.000Z';
    process.env.TZ = 'Asia/Kolkata';
    expect(computeLocalDateKey(lateUtc)).toBe('2026-12-22');

    process.env.TZ = 'America/Los_Angeles';
    expect(computeLocalDateKey(lateUtc)).toBe('2026-12-21');

    // Local midnight boundary check
    const beforeMid = new Date(2026, 11, 22, 23, 59, 0, 0);
    const afterMid = new Date(2026, 11, 23, 0, 1, 0, 0);
    expect(computeLocalDateKey(beforeMid)).toBe('2026-12-22');
    expect(computeLocalDateKey(afterMid)).toBe('2026-12-23');

    // DST spring-forward and fall-back days remain exact local days
    expect(computeLocalDateKey(new Date(2026, 2, 8, 3, 15, 0, 0))).toBe('2026-03-08');
    expect(computeLocalDateKey(new Date(2026, 10, 1, 1, 45, 0, 0))).toBe('2026-11-01');
  });

  it('moves an entry to another day when time edit crosses midnight or explicit date changes', () => {
    const crossedForward = adjustEntryTimeByMinutes('2026-12-22', '23:30', 60);
    expect(crossedForward).toEqual({ dateKey: '2026-12-23', time: '00:30' });

    const crossedBack = adjustEntryTimeByMinutes('2026-12-22', '00:15', -45);
    expect(crossedBack).toEqual({ dateKey: '2026-12-21', time: '23:30' });

    const explicitPatch = resolveJournalDateTimePatch('2026-12-25', '08:05');
    expect(explicitPatch?.dateKey).toBe('2026-12-25');
    expect(explicitPatch?.dayDate).toBe('2026-12-25');
    expect(explicitPatch?.time).toBe('08:05');
    expect(resolveJournalDateTimePatch('2026-02-30', '10:00')).toBeNull();
    expect(resolveJournalDateTimePatch('2026-12-25', '25:00')).toBeNull();
  });
});

describe('PART 8B — Day Notes migration (happy path, crash & resume, counts, same ids)', () => {
  it('writes safety copy first, preserves exact IDs/content, verifies counts, and marks done only after success', () => {
    const storage = createMemoryStorage();
    const notes: NoteItem[] = [
      makeNote({
        id: 'note_day_1',
        title: '2026-12-20 · Daily Journal',
        content: 'Walked by the lake.',
        dayDate: '2026-12-20',
        tags: ['journal'],
      }),
      makeNote({
        id: 'note_day_2',
        title: '2026-12-21 · Notes',
        content: 'Shipped feature.',
        tags: ['day:2026-12-21'],
      }),
      makeNote({
        id: 'note_regular_1',
        title: 'Grocery list',
        content: 'Apples, milk',
      }),
    ];

    const res = migrateDayNotesToJournal(notes, { storage });
    expect(res.status).toBe('migrated');
    expect(res.verified).toBe(true);
    expect(res.migratedCount).toBe(2);
    expect(isDayNotesMigrationVerified(storage)).toBe(true);

    // Exact same IDs preserved so links, reminders & sync keep working
    expect(res.notes.map((n) => n.id)).toEqual([
      'note_day_1',
      'note_day_2',
      'note_regular_1',
    ]);
    expect(res.notes[0].kind).toBe('journal');
    expect(res.notes[0].dateKey).toBe('2026-12-20');
    expect(res.notes[0].content).toBe('Walked by the lake.');
    expect(res.notes[1].kind).toBe('journal');
    expect(res.notes[1].dateKey).toBe('2026-12-21');
    expect(res.notes[2].kind).toBeUndefined();

    // Safety copy remains readable after verification
    const copy = readDayNotesSafetyCopy(storage);
    expect(copy?.count).toBe(2);
    expect(copy?.entries.map((e) => e.id)).toEqual(['note_day_1', 'note_day_2']);
    expect(storage.getItem(DAY_NOTES_SAFETY_COPY_KEY)).not.toBeNull();
    expect(storage.getItem(JOURNAL_MIGRATION_DONE_KEY)).not.toBeNull();

    // Re-running is idempotent
    const second = migrateDayNotesToJournal(res.notes, { storage });
    expect(second.status).toBe('already_migrated');
    expect(second.migratedCount).toBe(0);
  });

  it('recovers and finishes cleanly after a simulated crash mid-migration', () => {
    const storage = createMemoryStorage();
    const notes: NoteItem[] = [
      makeNote({ id: 'd1', title: '2026-12-18 Day', content: 'One', dayDate: '2026-12-18' }),
      makeNote({ id: 'd2', title: '2026-12-19 Day', content: 'Two', dayDate: '2026-12-19' }),
      makeNote({ id: 'd3', title: '2026-12-20 Day', content: 'Three', dayDate: '2026-12-20' }),
    ];

    // Crash after converting 1 note
    const crashed = migrateDayNotesToJournal(notes, { storage, simulateCrashAfter: 1 });
    expect(crashed.status).toBe('failed');
    expect(crashed.verified).toBe(false);
    expect(isDayNotesMigrationVerified(storage)).toBe(false);
    expect(storage.getItem(JOURNAL_MIGRATION_PROGRESS_KEY)).not.toBeNull();

    // Resume on next launch using the partial notes list
    const resumed = migrateDayNotesToJournal(crashed.notes, { storage });
    expect(resumed.status).toBe('resumed_and_migrated');
    expect(resumed.verified).toBe(true);
    expect(resumed.migratedCount).toBe(2);
    expect(isDayNotesMigrationVerified(storage)).toBe(true);
    expect(storage.getItem(JOURNAL_MIGRATION_PROGRESS_KEY)).toBeNull();
    expect(resumed.notes.every((n) => n.kind === 'journal')).toBe(true);
    expect(resumed.notes.map((n) => n.id)).toEqual(['d1', 'd2', 'd3']);
  });

  it('refuses to write migrated marker and leaves notes untouched if safety copy write fails', () => {
    const failingStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };
    const notes: NoteItem[] = [
      makeNote({ id: 'safe1', title: '2026-12-20 Day', content: 'Keep me', dayDate: '2026-12-20' }),
    ];
    const res = migrateDayNotesToJournal(notes, { storage: failingStorage });
    expect(res.status).toBe('failed');
    expect(res.verified).toBe(false);
    expect(res.notes[0].kind).toBeUndefined();
    expect(res.notes[0].content).toBe('Keep me');
    expect(isDayNotesMigrationVerified(failingStorage)).toBe(false);
  });
});

describe('PART 8B — Quick Log speed, sheet UX, and locked handling', () => {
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

  it('creates a quick journal entry in < 50 ms without loading the full editor and stays open for next line', () => {
    const saved: NoteItem[] = [];
    const onSave = vi.fn(({ text, tags, entryType }) => {
      const t0 = performance.now();
      const entry = createJournalNoteItem({ content: text, tags, entryType });
      saved.push(entry);
      const dt = performance.now() - t0;
      expect(dt).toBeLessThan(50);
      return { ok: true, savedAt: new Date(2026, 11, 22, 14, 15) };
    });

    act(() => {
      root.render(<QuickLogSheet open onClose={vi.fn()} onSave={onSave} />);
    });

    const input = container.querySelector('[data-testid="quick-log-input"]') as HTMLInputElement;
    const tagsInput = container.querySelector('[data-testid="quick-log-tags"]') as HTMLInputElement;
    const saveBtn = container.querySelector('[data-testid="quick-log-save"]') as HTMLButtonElement;

    const setVal = (el: HTMLInputElement, val: string) => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const start = performance.now();
    act(() => {
      setVal(input, 'Deployed build 42');
      setVal(tagsInput, 'ops, release');
    });
    act(() => {
      saveBtn.click();
    });
    expect(performance.now() - start).toBeLessThan(50);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saved[0].kind).toBe('journal');
    expect(saved[0].entryType).toBe('quick');
    expect(saved[0].tags).toEqual(['ops', 'release']);

    // Sheet stays open, cleared, and ready for the next rapid entry
    expect(container.querySelector('[data-testid="quick-log-sheet"]')).not.toBeNull();
    expect(input.value).toBe('');
    expect(container.querySelector('[data-testid="quick-log-feedback"]')?.textContent).toContain('02:15 PM');
  });
});

describe('PART 8B — calendar dots from metadata index (zero body scan) & vaulted entries', () => {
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

  it('computes calendar dots in one metadata pass without scanning vaulted note bodies', () => {
    let vaultedContentReads = 0;
    const vaultedNote = makeNote({
      id: 'v1',
      title: 'Private Log',
      kind: 'journal',
      entryType: 'journal',
      dateKey: '2026-12-22',
      time: '09:00',
      locked: true,
    });
    Object.defineProperty(vaultedNote, 'content', {
      get() {
        vaultedContentReads += 1;
        return 'TOP_SECRET_BODY_TEXT';
      },
      enumerable: true,
    });

    let emptyTitleVaultedReads = 0;
    const emptyTitleVaulted = makeNote({
      id: 'v2_empty',
      title: '',
      kind: 'journal',
      entryType: 'quick',
      dateKey: '2026-12-22',
      time: '11:00',
      locked: true,
    });
    Object.defineProperty(emptyTitleVaulted, 'content', {
      get() {
        emptyTitleVaultedReads += 1;
        return 'EMPTY_TITLE_SECRET_VALUE';
      },
      enumerable: true,
    });

    const idx = buildMetadataIndex([vaultedNote, emptyTitleVaulted]);
    expect(vaultedContentReads).toBe(0);
    expect(emptyTitleVaultedReads).toBe(0);
    expect(idx.byId.get('v2_empty')?.headline).toBe('Vaulted journal entry');
    expect(JSON.stringify(Array.from(idx.byId.values()))).not.toContain('TOP_SECRET_BODY_TEXT');
    expect(JSON.stringify(Array.from(idx.byId.values()))).not.toContain('EMPTY_TITLE_SECRET_VALUE');
    expect(getJournalCountForDate(idx, '2026-12-22')).toBe(2);

    // Search must NEVER match vaulted body text
    const searchIdx = createIncrementalSearchIndex([vaultedNote, emptyTitleVaulted]);
    expect(vaultedContentReads).toBe(0);
    expect(emptyTitleVaultedReads).toBe(0);
    expect(searchIdx.search('TOP_SECRET_BODY_TEXT').size).toBe(0);
    expect(searchIdx.search('EMPTY_TITLE_SECRET_VALUE').size).toBe(0);
    expect(searchIdx.search('Private Log').has('v1')).toBe(true);
    expect(searchIdx.search('22-12-2026').has('v1')).toBe(true);

    // Rendered JournalView must show zero vaulted plaintext
    act(() => {
      root.render(
        <JournalView
          notes={[vaultedNote, emptyTitleVaulted]}
          notebooks={[]}
          metadataIndex={idx}
          onOpenEntry={vi.fn()}
          onCreateEntry={vi.fn()}
          onOpenQuickLog={vi.fn()}
          onBack={vi.fn()}
        />
      );
    });
    expect(container.textContent).not.toContain('TOP_SECRET_BODY_TEXT');
    expect(container.textContent).not.toContain('EMPTY_TITLE_SECRET_VALUE');
    expect(container.innerHTML).not.toContain('EMPTY_TITLE_SECRET_VALUE');
    expect(container.querySelectorAll('[aria-label="Vaulted entry"]').length).toBe(2);

    // Incremental upsert updates calendar dots without rebuild
    const quick = createJournalNoteItem({
      content: 'Checked metrics',
      entryType: 'ops',
      dateKey: '2026-12-23',
      time: '10:30',
    });
    const nextIdx = upsertNoteInMetadataIndex(idx, quick);
    expect(getJournalCountForDate(nextIdx, '2026-12-23')).toBe(1);

    // WeeklyDateStrip renders journal dot from metadata index count
    act(() => {
      root.render(
        <WeeklyDateStrip
          selectedIso="2026-12-22"
          todayIso="2026-12-22"
          onSelectDate={vi.fn()}
          getDayMarker={(iso) => ({
            notesCount: nextIdx.calendarDotsByDate.get(iso)?.notesCount ?? 0,
            journalCount: nextIdx.calendarDotsByDate.get(iso)?.journalCount ?? 0,
            expenseCount: 0,
            checklistCount: 0,
          })}
        />
      );
    });
    expect(container.querySelectorAll('[data-dot="journal"]').length).toBeGreaterThanOrEqual(2);
  });
});

describe('PART 8B — 5,000-entry virtualization (< 100 ms) & vaulted display', () => {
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

  it('opens 5,000 journal entries quickly from metadata index and virtualizes day groups', () => {
    const notebooks: NotebookItem[] = [
      {
        id: 'nb_j',
        name: 'Daily',
        description: '',
        isDefault: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const entries: NoteItem[] = Array.from({ length: 5000 }, (_, i) => {
      const dayOffset = Math.floor(i / 5); // 1,000 distinct days
      const d = new Date(Date.UTC(2026, 11, 22 - dayOffset));
      const dateKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      return makeNote({
        id: `j_${i}`,
        title: i === 0 ? 'Latest Vaulted Entry' : `Entry #${i}`,
        content: i === 0 ? 'SECRET' : '',
        kind: 'journal',
        dateKey,
        dayDate: dateKey,
        time: `${String(9 + (i % 10)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}`,
        entryType: i % 3 === 0 ? 'quick' : i % 3 === 1 ? 'ops' : 'journal',
        tags: i % 2 === 0 ? ['work'] : ['life'],
        notebookId: 'nb_j',
        locked: i === 0,
      });
    });

    const t0 = performance.now();
    const index = buildMetadataIndex(entries);
    expect(getFilteredJournalDayGroups(index).length).toBe(1000);
    act(() => {
      root.render(
        <JournalView
          notes={entries}
          notebooks={notebooks}
          metadataIndex={index}
          onOpenEntry={vi.fn()}
          onCreateEntry={vi.fn()}
          onOpenQuickLog={vi.fn()}
          onBack={vi.fn()}
        />
      );
    });
    const renderMs = performance.now() - t0;
    expect(renderMs).toBeLessThan(100);

    // Virtualization: only a small bounded slice of the 1,000 day groups is mounted
    const mountedGroups = container.querySelectorAll('[data-testid="journal-day-group"]').length;
    expect(mountedGroups).toBeGreaterThan(0);
    expect(mountedGroups).toBeLessThan(25);

    // Vaulted entry shows lock badge
    expect(container.querySelector('[aria-label="Vaulted entry"]')).not.toBeNull();
  });
});

describe('PART 8B — bundle guard (JournalView stays strictly lazy-loaded)', () => {
  it('ensures JournalView is only dynamically imported and isolated in its own build chunk', () => {
    const rootDir = process.cwd();
    const appSrc = fs.readFileSync(path.join(rootDir, 'src', 'App.tsx'), 'utf8');
    expect(appSrc).toMatch(/lazy\s*\(\s*\(\)\s*=>\s*import\(['"]\.\/components\/JournalView['"]\)/);
    expect(appSrc).not.toMatch(/^\s*import\s+.*JournalView/m);

    const eagerFiles = ['src/main.tsx', 'src/components/NoteList.tsx', 'src/components/Sidebar.tsx'];
    for (const rel of eagerFiles) {
      const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
      expect(src).not.toMatch(/import\s+.*JournalView/);
    }

    // Old DayNotesCalendarView file must be removed
    expect(fs.existsSync(path.join(rootDir, 'src', 'components', 'DayNotesCalendarView.tsx'))).toBe(false);

    // When dist/ exists, verify JournalView is a separate chunk and absent from main index-*.js
    const assetsDir = path.join(rootDir, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const files = fs.readdirSync(assetsDir);
      const journalChunks = files.filter((f) => /^JournalView-.*\.js$/.test(f));
      const mainChunks = files.filter((f) => /^index-.*\.js$/.test(f));
      expect(journalChunks.length).toBeGreaterThanOrEqual(1);
      expect(mainChunks.length).toBeGreaterThanOrEqual(1);
      for (const mainFile of mainChunks) {
        const content = fs.readFileSync(path.join(assetsDir, mainFile), 'utf8');
        expect(content).not.toContain('journal-view');
      }
    }
  });
});
