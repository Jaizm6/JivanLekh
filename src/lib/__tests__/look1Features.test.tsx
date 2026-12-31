import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NOTEBOOK_COVER_PATTERNS,
  NotebookCoverArt,
} from '../notebookCovers';
import {
  THEME_SKINS,
  applySkinToDocument,
  parseExportedSkinJson,
  resolveEffectiveThemeConfig,
  serializeSkinConfig,
} from '../themeSkins';
import { countChecklistItems, resetAllChecklists } from '../checklistReset';
import { BUILT_IN_NOTE_TEMPLATES } from '../noteTemplates';
import { JOURNAL_MOODS, getJournalMoodSpec } from '../journalMood';
import { buildMetadataIndex } from '../metadataIndex';
import {
  normalizeAndUnsealWorkspace,
  prepareWorkspaceForBackupOrExport,
} from '../backupExportImport';
import { mergeJivanlekhData } from '../syncMerge';
import { createInitialWorkspaceData } from '../storage';
import { QuickLogSheet } from '../../components/QuickLogSheet';
import { WeeklyDateStrip } from '../../components/ui/WeeklyDateStrip';
import type { NotebookCoverPatternId, NoteItem } from '../../types/jivanlekh';

const REPO_ROOT = path.resolve(__dirname, '../../..');

describe('LOOK-1 — Covers, Themes, Checklist Reset, Quick Add, Templates, Journal Mood', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container.remove();
    root = null;
    delete document.documentElement.dataset.headingFont;
  });

  it('1. renders all 6 notebook cover patterns cleanly with none omitting overlay', () => {
    const ids = NOTEBOOK_COVER_PATTERNS.map((p) => p.id);
    expect(ids).toEqual(['none', 'checks', 'waves', 'hearts', 'stripes', 'dots']);

    for (const pat of ids) {
      act(() => {
        root!.render(
          <NotebookCoverArt
            coverId="solid-cobalt"
            coverPattern={pat as NotebookCoverPatternId}
            size="md"
          />
        );
      });
      const overlay = container.querySelector('[data-cover-pattern]');
      if (pat === 'none') {
        expect(overlay).toBeNull();
      } else {
        expect(overlay?.getAttribute('data-cover-pattern')).toBe(pat);
      }
    }
  });

  it('2. adds Cherry, Berry, and Blue skins plus offline Hindi-ready serif heading font', () => {
    const skinIds = THEME_SKINS.map((s) => s.id);
    expect(skinIds).toContain('cherry');
    expect(skinIds).toContain('berry');
    expect(skinIds).toContain('blue');

    const cfg = resolveEffectiveThemeConfig({
      skinId: 'cherry',
      themeMode: 'dark',
      headingFont: 'serif',
    });
    expect(cfg.skinId).toBe('cherry');
    expect(cfg.mode).toBe('dark');
    expect(cfg.headingFont).toBe('serif');

    applySkinToDocument(cfg);
    expect(document.documentElement.dataset.skin).toBe('cherry');
    expect(document.documentElement.dataset.themeMode).toBe('dark');
    expect(document.documentElement.dataset.headingFont).toBe('serif');

    const exported = serializeSkinConfig({
      skinId: cfg.skinId,
      themeMode: cfg.mode,
      headingFont: cfg.headingFont,
      stitchLevel: cfg.stitchLevel,
      customAccentColor: cfg.customAccentColor,
    });
    const parsed = parseExportedSkinJson(exported);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.config.skinId).toBe('cherry');
      expect(parsed.config.headingFont).toBe('serif');
    }

    const css = fs.readFileSync(path.join(REPO_ROOT, 'src/index.css'), 'utf8');
    expect(css).toContain('data-heading-font="serif"');
    expect(css).toContain('Noto Serif Devanagari');
    expect(css).toContain('Kohinoor Devanagari');
  });

  it('3. counts and resets markdown and expense checklists while skipping fenced code blocks', () => {
    const sample = [
      '# Routine',
      '- [x] Buy milk',
      '- [ ] Pack bag',
      '* [X] Send invoice',
      '1. [x] First step',
      '```markdown',
      '- [x] Stay checked inside code',
      '```',
      ':::expense',
      '- [x] Tea ₹20',
      '- [ ] Auto ₹50',
      ':::',
    ].join('\n');

    expect(countChecklistItems(sample)).toEqual({ total: 6, checked: 4 });

    const res = resetAllChecklists(sample);
    expect(res.resetCount).toBe(4);
    expect(res.nextContent).toContain('- [ ] Buy milk');
    expect(res.nextContent).toContain('* [ ] Send invoice');
    expect(res.nextContent).toContain('1. [ ] First step');
    expect(res.nextContent).toContain('- [ ] Tea ₹20');
    expect(res.nextContent).toContain('- [x] Stay checked inside code');
    expect(countChecklistItems(res.nextContent)).toEqual({ total: 6, checked: 0 });
  });

  it('4. QuickLogSheet Save as buttons route typed text to note, checklist, or drawing without breaking Quick Log', () => {
    const onSave = vi.fn(() => ({ ok: true, savedAt: new Date('2026-12-31T10:00:00') }));
    const onSaveAs = vi.fn(() => ({ ok: true }));
    const onClose = vi.fn();

    act(() => {
      root!.render(
        <QuickLogSheet open onClose={onClose} onSave={onSave} onSaveAs={onSaveAs} />
      );
    });

    const input = container.querySelector('[data-testid="quick-log-input"]') as HTMLInputElement;
    expect(input).not.toBeNull();

    const setValue = (el: HTMLInputElement, val: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };

    for (const target of ['note', 'checklist', 'drawing'] as const) {
      act(() => {
        setValue(input, `Item for ${target}`);
      });
      const btn = container.querySelector(`[data-testid="quick-add-${target}"]`) as HTMLButtonElement;
      expect(btn).not.toBeNull();
      act(() => {
        btn.click();
      });
      expect(onSaveAs).toHaveBeenCalledWith(target, {
        text: `Item for ${target}`,
        tags: [],
      });
    }
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('5. includes weekly reset, study plan, packing list, and meeting notes table templates with no forbidden topics', () => {
    const ids = BUILT_IN_NOTE_TEMPLATES.map((t) => t.id);
    expect(ids).toContain('tpl_weekly_reset');
    expect(ids).toContain('tpl_study_plan');
    expect(ids).toContain('tpl_packing_list');
    expect(ids).toContain('tpl_meeting_notes_table');

    const added = BUILT_IN_NOTE_TEMPLATES.filter((t) =>
      [
        'tpl_weekly_reset',
        'tpl_study_plan',
        'tpl_packing_list',
        'tpl_meeting_notes_table',
      ].includes(t.id)
    );
    for (const tpl of added) {
      const combined = `${tpl.name}\n${tpl.description}\n${tpl.content}`.toLowerCase();
      expect(combined).not.toMatch(/\b(water intake|habit tracker|screen time|expense|budget|goal tracker)\b/);
    }
    const meetingTpl = added.find((t) => t.id === 'tpl_meeting_notes_table')!;
    expect(meetingTpl.content).toContain('| Topic |');
  });

  it('6. tracks journal mood in metadata index (redacted when locked), renders calendar dot, and round-trips through backup/sync', async () => {
    expect(JOURNAL_MOODS.length).toBe(5);
    const happySpec = getJournalMoodSpec('happy')!;
    expect(happySpec.color).toMatch(/^#[0-9A-Fa-f]{6}$/);

    const notes: NoteItem[] = [
      {
        id: 'j_mood_1',
        title: 'Good morning',
        content: 'Felt steady and rested.',
        kind: 'journal',
        dateKey: '2026-12-31',
        time: '08:30',
        entryType: 'journal',
        mood: 'happy',
        notebookId: null,
        tags: [],
        pinned: false,
        favorite: false,
        color: 'gray',
        createdAt: '2026-12-31T08:30:00.000Z',
        updatedAt: '2026-12-31T08:30:00.000Z',
        deletedAt: null,
      },
      {
        id: 'j_mood_locked',
        title: 'Private',
        content: 'Secret text',
        kind: 'journal',
        dateKey: '2026-12-30',
        time: '21:00',
        entryType: 'journal',
        mood: 'stressed',
        locked: true,
        notebookId: null,
        tags: [],
        pinned: false,
        favorite: false,
        color: 'gray',
        createdAt: '2026-12-30T21:00:00.000Z',
        updatedAt: '2026-12-30T21:00:00.000Z',
        deletedAt: null,
      },
    ];

    const idx = buildMetadataIndex(notes);
    expect(idx.byId.get('j_mood_1')?.mood).toBe('happy');
    expect(idx.calendarDotsByDate.get('2026-12-31')?.mood).toBe('happy');
    // Locked note mood must never leak into metadata or calendar dots
    expect(idx.byId.get('j_mood_locked')?.mood).toBeNull();
    expect(idx.calendarDotsByDate.get('2026-12-30')?.mood ?? null).toBeNull();

    act(() => {
      root!.render(
        <WeeklyDateStrip
          selectedIso="2026-12-31"
          todayIso="2026-12-31"
          onSelectDate={() => {}}
          getDayMarker={(iso) => {
            const dot = idx.calendarDotsByDate.get(iso);
            return {
              notesCount: dot?.notesCount ?? 0,
              journalCount: dot?.journalCount ?? 0,
              expenseCount: 0,
              checklistCount: 0,
              mood: dot?.mood ?? null,
            };
          }}
        />
      );
    });
    const moodDot = container.querySelector('[data-testid="weekly-day-2026-12-31"] [data-dot="mood"]');
    expect(moodDot).not.toBeNull();
    expect(moodDot?.getAttribute('data-mood')).toBe('happy');

    // Additive round-trip through backup/restore & sync merge
    const ws = createInitialWorkspaceData();
    ws.settings = {
      ...ws.settings,
      skinId: 'berry',
      headingFont: 'serif',
    };
    ws.notebooks = [
      {
        ...ws.notebooks[0],
        coverPattern: 'waves',
      },
    ];
    ws.notes = notes;

    const exported = await prepareWorkspaceForBackupOrExport(ws);
    const restored = await normalizeAndUnsealWorkspace(exported);
    expect(restored.settings.skinId).toBe('berry');
    expect(restored.settings.headingFont).toBe('serif');
    expect(restored.notebooks[0].coverPattern).toBe('waves');
    expect(restored.notes.find((n) => n.id === 'j_mood_1')?.mood).toBe('happy');

    const remoteWs = {
      ...ws,
      notes: [{ ...notes[0], mood: 'calm' as const, updatedAt: '2026-12-31T09:00:00.000Z' }],
    };
    const merged = mergeJivanlekhData(ws, remoteWs);
    expect(merged.notes.find((n) => n.id === 'j_mood_1')?.mood).toBe('calm');
  });
});
